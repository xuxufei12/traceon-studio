import asyncio
import json
from uuid import uuid4
import httpx
from server import create_app
from test_api_mock import png


def test_idle_timeout_never_and_automatic_reload(tmp_path):
    async def run():
        now = [0]
        app = create_app(
            tmp_path, "test", True, idle_clock=lambda: now[0], idle_poll=0.01
        )
        transport = httpx.ASGITransport(app=app)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=transport,
                base_url="http://127.0.0.1",
                headers={"Authorization": "Bearer test"},
            ) as client,
        ):

            async def draw():
                result = await client.post(
                    "/generate",
                    files={"image": ("x.png", png(), "image/png")},
                    data={"config": json.dumps({"task_id": str(uuid4())})},
                )
                assert "event: complete" in result.text

            await draw()
            assert (await client.get("/health")).json()["model_loaded"]
            now[0] = 601
            await asyncio.sleep(0.12)
            assert not (await client.get("/health")).json()["model_loaded"]
            await client.post("/settings", json={"idle_minutes": 0})
            await draw()
            now[0] += 3600
            await asyncio.sleep(0.05)
            assert (await client.get("/health")).json()["model_loaded"]

    asyncio.run(run())
