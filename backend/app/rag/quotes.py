"""Helpers that check a quote really appears in a piece of text."""


def normalize_text(text: str) -> str:
    """Lowercase, unify quote marks and collapse whitespace, so small PDF differences do not matter."""
    text = text.replace("\u2019", "'").replace("\u2018", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    text = text.replace("\u2013", "-").replace("\u2014", "-")
    return " ".join(text.split()).lower()


def quote_in_text(quote: str, text: str, min_chars: int = 10) -> bool:
    """True if the quote (after normalising) is found inside the text."""
    clean_quote = normalize_text(quote)
    if len(clean_quote) < min_chars:
        return False  # tiny quotes prove nothing
    return clean_quote in normalize_text(text)
