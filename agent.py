from livekit import agents, rtc
from livekit.agents import Agent, AgentServer, AgentSession, inference

from app import AGENT_NAME, LANGUAGES, VOICE_LANGUAGE_ATTRIBUTE

# Warm one worker before calls; a cold Windows process can exceed the SDK's 10 seconds.
server = AgentServer(
    job_executor_type=agents.JobExecutorType.PROCESS,
    num_idle_processes=1,
    initialize_process_timeout=60,
)


def voice_instructions(language):
    return (
        f"You are a friendly voice assistant. Always speak natural {LANGUAGES[language]}, "
        "regardless of the language of the question. Keep each answer to three short sentences or fewer."
    )


@server.rtc_session(agent_name=AGENT_NAME)
async def voice_demo(ctx: agents.JobContext):
    participant = await ctx.wait_for_participant(kind=rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD)
    language = participant.attributes.get(VOICE_LANGUAGE_ATTRIBUTE, "vi")
    if language not in LANGUAGES:
        language = "vi"
    assistant = Agent(instructions=voice_instructions(language))
    session = AgentSession(
        llm=inference.RealtimeModel(model="openai/gpt-realtime-2.1", voice="marin"),
    )

    @ctx.room.local_participant.register_rpc_method("setVoiceLanguage")
    async def set_voice_language(data: rtc.RpcInvocationData) -> str:
        nonlocal language
        if data.caller_identity != participant.identity or data.payload not in LANGUAGES:
            raise rtc.RpcError(2000, "Invalid language change request")
        await assistant.update_instructions(voice_instructions(data.payload))
        language = data.payload
        return language

    await session.start(room=ctx.room, agent=assistant)
    await session.generate_reply(
        instructions=f"Greet the listener briefly in {LANGUAGES[language]} and ask how you can help."
    )


if __name__ == "__main__":
    agents.cli.run_app(server)
