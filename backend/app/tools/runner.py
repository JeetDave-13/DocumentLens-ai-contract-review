"""Run a LangChain tool safely. Bad input becomes an error dict instead of a crash."""
import logging

from pydantic import ValidationError

logger = logging.getLogger("doclens.tools")


def run_tool(tool, arguments: dict) -> dict:
    try:
        return tool.invoke(arguments)
    except ValidationError:
        return {"error": "Invalid tool input"}
    except Exception as error:
        logger.error("Tool %s failed (%s)", getattr(tool, "name", "?"), type(error).__name__)
        return {"error": "Tool failed"}
