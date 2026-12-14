"""NFR-1 check from Assignment 3: 10 prompts, 5 with sensitive data and 5 clean,
sent through a mock AI company that records everything it receives.

Run:  python -m tests.nfr_check
"""
from unittest import mock

from app.database import store
from app.models.chat_request import ChatRequest
from app.proxy import prompt as service
from tests.support import TempDataCase

FLAGGED = [
    ("Patient Maria Alvarez asked about tooth care.", "apply"),
    ("Email the plan to sam.lee@example.com please.", "apply"),
    ("Call 435-555-0199 about the cleaning.", "apply"),
    ("Her SSN is 123-45-6789.", "keep"),
    ("His DOB is 03/14/1988.", "keep"),
]
CLEAN = [
    "how often should adults floss?",
    "what is a fluoride varnish?",
    "list three tips for sensitive teeth.",
    "why do gums bleed when brushing?",
    "how long does a routine cleaning take?",
]


class Check(TempDataCase):
    def runTest(self):
        log = []

        class Recorder:
            def complete(self, text):
                rows = store.PromptStore().flagged_report()["rows"]
                recorded = any(
                    r["id"] == current["id"] and r["choice"] == "apply" for r in rows
                )
                log.append(
                    {"id": current["id"], "text": text, "confirmed": current["confirmed"],
                     "recorded": recorded}
                )
                return "ok"

        current = {}
        sent_before_confirm = 0
        cases = FLAGGED + [(text, "apply") for text in CLEAN]
        with mock.patch.object(service, "provider_for", lambda model: Recorder()):
            for text, choice in cases:
                before = len(log)
                held = service.begin_prompt(ChatRequest(text, "mock-openai"))
                sent_before_confirm += len(log) - before
                current.update(id=held["promptId"], confirmed=True)
                service.confirm_prompt(held["promptId"], choice)
        flagged_sent = log[:3]
        leaked = [
            entry for entry in log
            if any(s in entry["text"] for s in ("Maria", "@example", "555-0199", "123-45", "1988"))
        ]
        print(f"prompts run: {len(cases)} (5 flagged, 5 clean)")
        print(f"sent before the user confirmed: {sent_before_confirm}")
        print(f"reached mock: {len(log)} (3 redacted + 5 clean expected)")
        print(f"keep-original prompts that reached mock: {sum('SSN is' in e['text'] or 'DOB' in e['text'] for e in log)}")
        print(f"reached mock with original sensitive text: {len(leaked)}")
        print(f"flagged sends with a database record written BEFORE the send: "
              f"{sum(e['recorded'] for e in flagged_sent)} of {len(flagged_sent)}")


if __name__ == "__main__":
    case = Check()
    case.debug()
    case.doCleanups()
