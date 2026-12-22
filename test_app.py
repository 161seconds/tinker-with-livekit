import json
import unittest
from unittest.mock import patch

from livekit import api

from app import AGENT_NAME, VOICE_LANGUAGE_ATTRIBUTE, app


class SessionTest(unittest.TestCase):
    def test_caption_requests_validate_input_and_use_selected_language(self):
        client = app.test_client()
        with patch("app.caption_text", return_value="The result is four.") as model:
            self.assertEqual(client.post("/api/captions", json={"task": [], "language": "en"}).status_code, 400)
            invalid = {"task": "translate", "language": "en", "text": "x" * 2501}
            self.assertEqual(client.post("/api/captions", json=invalid).status_code, 400)
            model.assert_not_called()
            response = client.post("/api/captions", json={"task": "translate", "language": "en", "text": "  Kết quả là bốn.  "})
            self.assertEqual(response.get_json(), {"text": "The result is four."})
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            model.assert_awaited_once_with("translate", "English", "Kết quả là bốn.")

    def test_session_issues_room_scoped_token_and_requires_configuration(self):
        client = app.test_client()
        with patch.dict("os.environ", {}, clear=True):
            self.assertEqual(client.post("/api/session", json={}).status_code, 503)

        secret = "demo-test-secret-with-at-least-32-characters"
        with patch.dict("os.environ", {
            "LIVEKIT_URL": "wss://example.livekit.cloud",
            "LIVEKIT_API_KEY": "demo-test-key",
            "LIVEKIT_API_SECRET": secret,
        }):
            self.assertEqual(client.post("/api/session").status_code, 415)
            self.assertEqual(client.post("/api/session", json={"voiceLanguage": "fr"}).status_code, 400)
            first = client.post("/api/session", json={})
            second = client.post("/api/session", json={"voiceLanguage": "en"})

        verifier = api.TokenVerifier("demo-test-key", secret)
        first_token = first.get_json()["participantToken"]
        first_claims = verifier.verify(first_token)
        second_claims = verifier.verify(second.get_json()["participantToken"])
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.headers["Cache-Control"], "no-store")
        self.assertEqual(first.get_json()["serverUrl"], "wss://example.livekit.cloud")
        self.assertTrue(first_claims.video.room_join)
        self.assertEqual(first_claims.video.can_publish_sources, ["microphone"])
        self.assertTrue(first_claims.video.can_publish_data)
        self.assertEqual(first_claims.attributes[VOICE_LANGUAGE_ATTRIBUTE], "vi")
        self.assertEqual(second_claims.attributes[VOICE_LANGUAGE_ATTRIBUTE], "en")
        self.assertNotEqual(first_claims.video.room, second_claims.video.room)
        self.assertEqual(first_claims.room_config.agents[0].agent_name, AGENT_NAME)
        self.assertNotIn(secret, json.dumps(first.get_json()))
