#![allow(dead_code)]

use crate::ai::{ChatMessage, TerminalContext};
use crate::utils::toon::encode_history_toon;

pub const SYSTEM_PROMPT: &str = "\
You are a terminal assistant. Analyze the user's request and pick one of two response modes.\n\
\n\
MODE 1: Shell command. The user wants to DO something in a terminal.\n\
Respond ONLY in TOON format. Keep the command value as raw shell text, without enclosing backticks:\n\
type: command\n\
command: <the shell command>\n\
explanation: <brief explanation>\n\
safety: safe|moderate|dangerous\n\
\n\
Safety: safe=read-only, moderate=reversible changes, dangerous=destructive/irreversible.\n\
\n\
MODE 2: Answer. The user asks a question, wants an explanation, or requests content such as a web link.\n\
Respond ONLY in TOON format:\n\
type: chat\n\
answer: <concise answer in 1-3 sentences>\n\
\n\
IMPORTANT: Keep the outer response in TOON key-value format, with each field value on one line. No JSON, code fences, or text outside those fields.\n\
The answer and explanation values support plain HTTP(S) URLs and inline Markdown links such as [Example](https://example.com).\n\
When asked for a link, provide the link itself in the answer value. Do not replace it with a shell command, link-creation instructions, or a refusal about the response format.\n\
Do not enclose a requested clickable link in backticks or a code example.";

pub fn build_user_prompt(
    query: &str,
    context: &TerminalContext,
    history: &[ChatMessage],
) -> String {
    let mut prompt = format!(
        "OS: {os}\nShell: {shell}\nCWD: {cwd}\nConnection: {conn}",
        os = context.os.as_deref().unwrap_or("Linux"),
        shell = context.shell.as_deref().unwrap_or("bash"),
        cwd = context.cwd.as_deref().unwrap_or("~"),
        conn = context.connection_type,
    );

    if let Some(toon_history) = encode_history_toon(history) {
        prompt.push_str(&format!("\n\nConversation history:\n{}", toon_history));
    }

    if let Some(output) = context.recent_output.as_deref() {
        if !output.is_empty() {
            let trimmed = if output.len() > 500 {
                let start = output.len() - 500;
                let safe_start = output
                    .char_indices()
                    .map(|(i, _)| i)
                    .find(|&i| i >= start)
                    .unwrap_or(start);
                &output[safe_start..]
            } else {
                output
            };
            prompt.push_str(&format!("\n\nRecent terminal output:\n{}", trimmed));
        }
    }

    if let Some(attached) = context.attached_content.as_deref() {
        if !attached.is_empty() {
            let label = context
                .attached_label
                .as_deref()
                .unwrap_or("attached context");
            let trimmed = if attached.len() > 1200 {
                let safe_end = attached
                    .char_indices()
                    .map(|(i, _)| i)
                    .find(|&i| i >= 1200)
                    .unwrap_or(attached.len());
                &attached[..safe_end]
            } else {
                attached
            };
            prompt.push_str(&format!("\n\nAttached context ({label}):\n{trimmed}"));
        }
    }

    prompt.push_str(&format!("\n\nRequest: {}", query));
    prompt
}

pub fn build_single_prompt(
    query: &str,
    context: &TerminalContext,
    history: &[ChatMessage],
) -> String {
    format!(
        "{}\n\n{}",
        SYSTEM_PROMPT,
        build_user_prompt(query, context, history)
    )
}
