"""Native JSON auth shares the website credential, CSRF, throttle and membership boundary."""
import os
import time
import unittest
from unittest.mock import patch

import jwt

from app import app
from services.sammytv.auth import COOKIE_NAME
from services.sammytv.sessions import CSRF_COOKIE
from test_sammytv_catalogue import CatalogueTests, FAMILY, MEMBER, OTHER_FAMILY, PROFILE, SECRET, VIDEO
from test_sammytv_family_accounts import FamilyRepository, HASH, PASSWORD


class NativeTests(unittest.TestCase):
    sign_in = CatalogueTests.sign_in

    def setUp(self):
        self.env = patch.dict(os.environ, SAMMYTV_MODE='catalogue', SAMMYTV_SESSION_SECRET=SECRET,
                              SAMMYTV_PARENT_EMAILS='parent@example.test', SAMMYTV_YOUTUBE_PLAYBACK_ENABLED='1')
        self.env.start()
        self.repo = FamilyRepository()
        self.adapter = patch('services.sammytv.views.CatalogueRepository', return_value=self.repo)
        self.adapter.start()
        self.client = app.test_client()

    def tearDown(self):
        self.adapter.stop()
        self.env.stop()

    def bootstrap(self):
        response = self.client.get('/sammytv/api/session', base_url='https://localhost')
        self.assertEqual(response.status_code, 200)
        return response.json['csrf_token']

    def login(self, **changes):
        form = dict(csrf_token=self.bootstrap(), role='child', username='RAILFAN', password=PASSWORD)
        return self.client.post('/sammytv/api/signin', base_url='https://localhost', data=form | changes)

    def test_signed_out_bootstrap_is_private_and_contains_no_catalogue_or_identity(self):
        result = self.client.get('/sammytv/api/session')
        self.assertEqual(set(result.json), {'viewer', 'csrf_token'})
        self.assertIsNone(result.json['viewer'])
        self.assertEqual(self.repo.calls, [])
        self.assertEqual(result.headers['Cache-Control'], 'private, no-store')
        self.assertEqual(result.headers['Vary'], 'Cookie')
        self.assertNotIn('Access-Control-Allow-Origin', result.headers)
        cookie = result.headers['Set-Cookie']
        for flag in ('HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/sammytv'):
            self.assertIn(flag, cookie)
        self.assertEqual(self.client.get_cookie(CSRF_COOKIE, path='/sammytv').value, result.json['csrf_token'])

    def test_native_child_login_reuses_hash_snapshot_and_returns_cookie_without_redirect_or_token(self):
        result = self.login(family_id=OTHER_FAMILY, role_claim='parent')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json, {'signed_in': True})
        self.assertNotIn('Location', result.headers)
        self.repo.child_credentials.assert_called_once_with('railfan')
        self.repo.child_session.assert_called_once_with(MEMBER, HASH)
        cookie = self.client.get_cookie(COOKIE_NAME, path='/sammytv')
        self.assertTrue(cookie.secure); self.assertTrue(cookie.http_only)
        claims = jwt.decode(cookie.value, SECRET, algorithms=['HS256'], audience='sammytv', issuer='cxms:sammytv')
        self.assertEqual(claims['family_id'], FAMILY)
        self.assertNotIn('role', claims)
        session = self.client.get('/sammytv/api/session').json
        self.assertEqual(session['viewer'], {'profile_id': PROFILE, 'nickname': 'S', 'brand_name': 'SammyTV', 'role': 'viewer'})
        for private in (PASSWORD, HASH, cookie.value, FAMILY):
            self.assertNotIn(private, str(session))
        self.assertEqual(self.client.get('/sammytv/api/catalogue').json['videos'][0]['id'], VIDEO)
        self.assertEqual(self.client.get('/sammytv/admin').status_code, 403)

    def test_native_parent_login_and_invitation_reuse_existing_verified_flow(self):
        result = self.login(role='parent', email=' PARENT@example.test ', invitation='b' * 32)
        self.assertEqual(result.json, {'signed_in': True})
        self.repo.verify_parent.assert_called_once_with('parent@example.test', PASSWORD)
        self.repo.accept_parent_invite.assert_called_once()
        self.repo.provision_parent.assert_not_called()

    def test_native_bad_password_is_generic_json_and_issues_no_session(self):
        result = self.login(password='wrong password')
        self.assertEqual(result.status_code, 401)
        self.assertEqual(result.json['error'], 'signin_failed')
        self.assertIn('Check your username and password', result.json['message'])
        self.assertIsNone(self.client.get_cookie(COOKIE_NAME, path='/sammytv'))
        self.assertNotIn('wrong password', result.text)

    def test_unknown_parent_cannot_provision_without_allowlist(self):
        self.repo.existing_parent.return_value = None
        self.assertEqual(self.login(role='parent', email='unknown@example.test').status_code, 401)
        self.repo.provision_parent.assert_not_called()

    def test_csrf_required_for_native_writes_and_not_replaced_by_json_header(self):
        self.bootstrap()
        for path in ('/sammytv/api/signin', '/sammytv/api/logout'):
            self.sign_in()
            result = self.client.post(path, headers={'Accept': 'application/json'}, data={'csrf_token': 'forged'})
            self.assertEqual(result.status_code, 400)
            self.assertIsNotNone(result.json)
        self.repo.child_credentials.assert_not_called()

    def test_expired_csrf_and_oversized_auth_fail_before_credential_work(self):
        token = jwt.encode({'nonce': 'old', 'aud': 'sammytv:csrf', 'exp': int(time.time()) - 1}, SECRET, algorithm='HS256')
        self.client.set_cookie(CSRF_COOKIE, token, path='/sammytv')
        result = self.client.post('/sammytv/api/signin', data={'csrf_token': token})
        self.assertEqual(result.status_code, 400)
        result = self.client.post('/sammytv/api/signin', data={'password': 'x' * 17000})
        self.assertEqual(result.status_code, 413)
        self.assertIsNotNone(result.json)
        self.repo.verify_parent.assert_not_called()

    def test_native_login_keeps_database_throttling_and_returns_json_429(self):
        self.repo.auth_limit.return_value = False
        result = self.login()
        self.assertEqual(result.status_code, 429)
        self.assertIn('Too many attempts', result.json['message'])
        self.repo.child_credentials.assert_not_called()

    def test_session_rechecks_membership_profile_family_and_session_version(self):
        for row, key, value in ((self.repo.member_row, 'active', False),
                                (self.repo.profile_row, 'enabled', False),
                                (self.repo.family_row, 'enabled', False),
                                (self.repo.member_row, 'session_version', 2),
                                (self.repo.profile_row, 'member_id', OTHER_FAMILY)):
            previous = row[key]
            self.sign_in()
            row[key] = value
            self.assertIsNone(self.client.get('/sammytv/api/session').json['viewer'])
            self.assertEqual(self.client.get('/sammytv/api/catalogue').status_code, 401)
            self.assertEqual(self.client.get(f'/sammytv/api/videos/{VIDEO}/playback').status_code, 401)
            row[key] = previous

    def test_profile_and_role_come_from_current_membership_not_callers_claims(self):
        self.sign_in(role='parent')
        result = self.client.get('/sammytv/api/session', query_string={'profile_id': OTHER_FAMILY, 'family_id': OTHER_FAMILY})
        self.assertEqual(result.json['viewer']['profile_id'], PROFILE)
        self.assertEqual(result.json['viewer']['role'], 'viewer')
        self.repo.member_row['role'] = 'parent'
        self.assertEqual(self.client.get('/sammytv/api/session').json['viewer']['role'], 'parent')

    def test_hidden_or_other_family_videos_are_not_available_to_native_playback(self):
        self.sign_in()
        for change in ({'status': 'hidden'}, {'family_id': OTHER_FAMILY}):
            original = self.repo.rows[0].copy()
            self.repo.rows[0].update(change)
            self.assertEqual(self.client.get('/sammytv/api/catalogue').json['videos'], [])
            self.assertEqual(self.client.get(f'/sammytv/api/videos/{VIDEO}/playback').status_code, 404)
            self.repo.rows[0] = original

    def test_native_logout_clears_cookies_and_rejects_later_catalogue_requests(self):
        self.login()
        result = self.client.post('/sammytv/api/logout', data={'csrf_token': self.bootstrap()})
        self.assertEqual(result.json, {'signed_out': True})
        self.assertIsNone(self.client.get_cookie(COOKIE_NAME, path='/sammytv'))
        self.assertEqual(self.client.get('/sammytv/api/catalogue').status_code, 401)
        self.assertIsNone(self.client.get('/sammytv/api/session').json['viewer'])

    def test_preview_mode_does_not_expose_native_sessions(self):
        with patch.dict(os.environ, SAMMYTV_MODE='preview'):
            result = self.client.get('/sammytv/api/session')
        self.assertEqual(result.status_code, 503)
        self.assertNotIn('csrf_token', result.json)

    def test_native_catalogue_conveys_thumbnail_switch(self):
        self.sign_in()
        with patch.dict(os.environ, SAMMYTV_YOUTUBE_THUMBNAILS_ENABLED='0'):
            self.assertFalse(self.client.get('/sammytv/api/catalogue').json['thumbnails_enabled'])


if __name__ == '__main__':
    unittest.main()
