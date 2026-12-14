import unittest

from app.proxy.prompt import Prompt
from app.scrub.catalog import RedactionCatalog

SAMPLE = (
    "Patient Maria Alvarez, DOB 03/14/1988, phone 435-555-0199, asked about tooth care. "
    "Her email is maria.alvarez@example.com and her SSN is 123-45-6789."
)


def placeholders(text):
    return [span["placeholder"] for span in RedactionCatalog().findSpans(text)]


class RedactionTests(unittest.TestCase):
    def test_sample_prompt_flags_five_items(self):
        self.assertEqual(
            placeholders(SAMPLE), ["[PATIENT]", "[DATE]", "[PHONE]", "[EMAIL]", "[SSN]"]
        )

    def test_apply_redaction_removes_every_original(self):
        prompt = Prompt()
        prompt.accept(SAMPLE)
        prompt.flagSensitive(prompt.scan())
        sent = prompt.applyRedaction()
        for secret in ("Maria", "03/14/1988", "435-555-0199", "@example.com", "123-45-6789"):
            self.assertNotIn(secret, sent)
        self.assertIn("asked about tooth care", sent)

    def test_card_address_and_written_date_are_flagged(self):
        text = "card 4111 1111 1111 1111, lives at 45 North Main Street, born March 14, 1988"
        self.assertEqual(placeholders(text), ["[CARD]", "[ADDRESS]", "[DATE]"])

    def test_ordinary_sentence_is_not_flagged(self):
        self.assertEqual(placeholders("josh came in today"), [])

    def test_empty_text_has_no_spans(self):
        self.assertEqual(placeholders(""), [])

    @unittest.expectedFailure  # Known issue: only the dashed SSN format is matched.
    def test_ssn_written_with_spaces_is_flagged(self):
        self.assertIn("[SSN]", placeholders("SSN 123 45 6789"))

    @unittest.expectedFailure  # Known issue: any two capitalized words look like a name.
    def test_place_name_is_not_flagged_as_patient(self):
        self.assertEqual(placeholders("We are in Salt Lake City"), [])


if __name__ == "__main__":
    unittest.main()
