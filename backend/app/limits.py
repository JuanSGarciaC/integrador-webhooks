"""Tope al cuerpo de las peticiones, antes de que FastAPI lo lea entero en memoria."""
from starlette.requests import Request
from starlette.responses import JSONResponse


class LimitBody:
    """Middleware ASGI. Cuenta lo que llega, no lo que declara Content-Length: también corta los envíos por trozos."""

    def __init__(self, app, max_bytes: int):
        self.app, self.max_bytes = app, max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        body = bytearray()
        async for chunk in Request(scope, receive).stream():
            body += chunk
            if len(body) > self.max_bytes:
                return await JSONResponse({"detail": "cuerpo demasiado grande"}, status_code=413)(scope, receive, send)
        pending = [{"type": "http.request", "body": bytes(body), "more_body": False}]

        async def replay():
            return pending.pop() if pending else await receive()

        await self.app(scope, replay, send)
