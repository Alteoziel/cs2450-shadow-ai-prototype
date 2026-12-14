from app.models.chat_request import ChatRequest
from app.proxy.prompt import begin_prompt, confirm_prompt, flagged_report
from app.proxy.providers.gateway import available_models
from app.proxy.providers.keys import FAKE_KEY, save_keys
from tests.support import TempDataCase
from tests.test_redaction import SAMPLE


class PromptFlowTests(TempDataCase):
    def scan(self, text=SAMPLE, model="mock-openai", active=True):
        return begin_prompt(ChatRequest(text, model, active))

    def test_empty_prompt_is_rejected(self):
        self.assertEqual(self.scan("   ")["message"], "Enter a prompt before submitting.")

    def test_office_that_cannot_send_sends_nothing(self):
        result = self.scan(active=False)
        self.assertFalse(result["ok"])
        self.assertEqual(flagged_report()["rows"], [])

    def test_prompt_is_held_until_confirmed(self):
        self.scan()
        row = flagged_report()["rows"][0]
        self.assertEqual((row["choice"], row["text_sent"]), ("held", ""))

    def test_keep_original_is_blocked_and_logged(self):
        result = confirm_prompt(self.scan()["promptId"], "keep")
        row = flagged_report()["rows"][0]
        self.assertFalse(result["ok"])
        self.assertEqual((row["choice"], row["text_sent"]), ("blocked", ""))

    def test_model_without_a_key_is_refused(self):
        result = confirm_prompt(self.scan(model="gpt-4o")["promptId"], "apply")
        self.assertIn("Nothing was sent", result["message"])

    def test_saved_keys_unlock_all_three_companies(self):
        self.assertEqual(len(available_models()), 2)
        save_keys(FAKE_KEY, FAKE_KEY, FAKE_KEY)
        companies = {model["company"] for model in available_models()}
        self.assertEqual(companies, {"Mock", "OpenAI", "Anthropic", "Gemini"})
