from app.models.chat_request import ChatRequest
from app.proxy.prompt import begin_prompt, confirm_prompt, flagged_report
from tests.support import TempDataCase
from tests.test_redaction import SAMPLE


class AdminLogTests(TempDataCase):
    def setUp(self):
        super().setUp()
        for model in ("mock-openai", "mock-anthropic"):
            for choice in ("apply", "keep"):
                held = begin_prompt(ChatRequest(SAMPLE, model))
                confirm_prompt(held["promptId"], choice)

    def count(self, **filters):
        return len(flagged_report(**filters)["rows"])

    def test_no_filter_returns_every_row(self):
        self.assertEqual(self.count(), 4)

    def test_filters_work_alone_and_together(self):
        self.assertEqual(self.count(model="mock-openai"), 2)
        self.assertEqual(self.count(blocked_only=True), 2)
        self.assertEqual(self.count(model="mock-openai", blocked_only=True), 1)

    def test_unknown_model_returns_empty_list(self):
        self.assertEqual(flagged_report(model="nonsense"), {"status": "ok", "rows": []})

    def test_row_records_how_many_items_were_flagged(self):
        self.assertTrue(all(row["secret_count"] == 5 for row in flagged_report()["rows"]))
