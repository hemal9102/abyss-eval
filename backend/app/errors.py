"""Error helpers: the JSON envelope matches the old contract."""

from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "bad_request"):
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def error_response(message: str, status: int, code: str = "bad_request") -> JSONResponse:
    return JSONResponse({"error": message, "code": code}, status_code=status)


async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
    return error_response(exc.message, exc.status, exc.code)
