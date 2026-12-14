"""Fixed rules that flag possible risks in extracted clauses.

Rules are plain Python and regular expressions, so they are repeatable and easy to explain.
A MISSING clause is never "high" risk: we only say it was not found and should be checked.
"""
import re

from app.schemas.clauses import ExtractedClause, RiskFlag

SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2, "info": 3}
NUMBER_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
                "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}

# What to say when a clause was not found
MISSING_NOTES = {
    "termination": ("info", "No termination clause was found. Check how the agreement can be ended."),
    "liability_cap": ("info", "No liability cap was found. Liability may be uncapped, so check this manually."),
    "indemnification": ("info", "No indemnification clause was found. This may be fine; check manually."),
    "governing_law": ("low", "No governing-law clause was found. It may be unclear which law applies."),
    "confidentiality": ("info", "No confidentiality clause was found. Check this if the contract involves secrets."),
    "non_compete": ("info", "No non-compete clause was found."),
    "payment_terms": ("info", "No payment terms were found."),
    "renewal_expiration": ("info", "No term or renewal clause was found. Check how long the agreement lasts."),
}


def make_flag(clause: ExtractedClause, name: str, severity: str, explanation: str) -> RiskFlag:
    return RiskFlag(
        clause_type=clause.clause_type,
        risk_name=name,
        severity=severity,
        explanation=explanation + " This is a possible risk, not legal advice.",
        evidence_chunk_id=clause.evidence_chunk_id,
        page_number=clause.page_number,
        evidence_quote=clause.clause_text,
        source="rule",
    )


def find_duration_in_years(text: str) -> float | None:
    """Find phrases like '2 years', 'two (2) years' or '18 months'. Returns years or None."""
    pattern = r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b\s*(?:\(\d+\)\s*)?(year|years|month|months)\b"
    match = re.search(pattern, text)
    if match is None:
        return None
    number_text, unit = match.group(1), match.group(2)
    number = int(number_text) if number_text.isdigit() else NUMBER_WORDS[number_text]
    return number / 12 if unit.startswith("month") else float(number)


def check_rules(clause: ExtractedClause) -> list[RiskFlag]:
    """Apply the rubric to ONE clause."""
    kind = clause.clause_type
    text = clause.clause_text.lower()
    flags: list[RiskFlag] = []

    # ---- clause missing ----
    if not clause.found:
        if clause.note.startswith("Extraction"):
            return []  # extraction failed, so we do not know whether it is missing
        severity, message = MISSING_NOTES[kind]
        flags.append(RiskFlag(clause_type=kind, risk_name="Clause not found", severity=severity,
                              explanation=message, source="rule"))
        return flags

    # ---- clause found ----
    if kind == "liability_cap":
        if re.search(r"unlimited|no (cap|limit)", text):
            flags.append(make_flag(clause, "Possible unlimited liability", "high",
                                   "The text suggests liability may not be capped."))

    elif kind == "termination":
        if re.search(r"for convenience|without cause|at any time", text):
            flags.append(make_flag(clause, "Termination without cause", "medium",
                                   "A party may be able to end the agreement without a reason. Check who has this right."))
        has_notice = re.search(r"\b(\d+|seven|ten|fifteen|thirty|sixty|ninety)\b[^.]{0,40}\b(days?|months?)\b", text)
        if not has_notice:
            flags.append(make_flag(clause, "No notice period detected", "low",
                                   "No number of days or months for notice was found in this clause."))

    elif kind == "non_compete":
        years = find_duration_in_years(text)
        if years is None:
            flags.append(make_flag(clause, "Non-compete with no clear duration", "medium",
                                   "A non-compete limits future business. No duration was detected."))
        elif years > 2:
            flags.append(make_flag(clause, "Long non-compete", "high",
                                   f"The restriction appears to last about {years:g} years."))
        else:
            flags.append(make_flag(clause, "Non-compete present", "medium",
                                   "A non-compete limits future business. Check its scope and area."))

    elif kind == "confidentiality":
        if re.search(r"perpetual|in perpetuity|indefinite", text):
            flags.append(make_flag(clause, "Confidentiality with no end date", "medium",
                                   "The duty to keep information secret may never expire."))

    elif kind == "payment_terms":
        if re.search(r"non-?refundable", text):
            flags.append(make_flag(clause, "Non-refundable payments", "low",
                                   "Some payments may not be refunded."))
        net_match = re.search(r"net\s*(\d+)", text)
        if net_match and int(net_match.group(1)) > 60:
            flags.append(make_flag(clause, "Long payment period", "low",
                                   f"Payment is due after {net_match.group(1)} days."))

    elif kind == "renewal_expiration":
        if re.search(r"automatic(ally)? renew|auto-?renew|evergreen", text):
            flags.append(make_flag(clause, "Automatic renewal", "medium",
                                   "The agreement may renew by itself. Check the deadline to cancel."))

    elif kind == "indemnification":
        mutual = re.search(r"each party|either party|both parties|mutual", text)
        if not mutual:
            flags.append(make_flag(clause, "Indemnity may be one-sided", "low",
                                   "No wording about both parties was found. Check who must indemnify whom."))

    return flags


def sort_flags(flags: list[RiskFlag]) -> list[RiskFlag]:
    return sorted(flags, key=lambda flag: SEVERITY_ORDER.get(flag.severity, 9))
