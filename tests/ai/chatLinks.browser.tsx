import { createRoot } from 'react-dom/client';

import type { AiDisplayEntry } from '../../src/ai/types/common';
import { AiChatMessage } from '../../src/components/ai/AiChatMessage';
import '../../src/index.css';

const opened: string[] = [];
const commands: string[] = [];
const copied: string[] = [];
const command = "printf 'https://command.example/'";

/** Record browser-opening requests without launching a browser or using native IPC. */
async function invoke(channel: string, ...args: unknown[]) {
    if (channel !== 'shell:open' || typeof args[0] !== 'string') {
        throw new Error(`Unexpected fixture IPC: ${channel}`);
    }
    opened.push(args[0]);
}

Object.assign(window, {
    ipcRenderer: { invoke, on: () => () => {}, off() {}, send() {} },
    chatLinksFixture: { opened, commands, copied, command },
});
Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => copied.push(text) },
});

const entry: AiDisplayEntry = {
    id: 'ask-links',
    query: 'Show links without changing this prompt: https://query.example/ and `curl`.',
    result: {
        answer: [
            '![Answer image](https://images.example.com/answer.png)',
            'Answer first line\nAnswer second line',
            "Use 'index.js' with `printf '%s\\n' 'hello'`.",
            "[Answer 'guide'](https://example.com/search?q='answer')",
            "Here's a random link for you: https://example.com.",
            '[Project](https://github.com/zync-sh/zync)',
            '[Blocked file](file:///etc/passwd) and [Blocked script](javascript:alert(1)).',
            '`https://inline-code.example/`',
            '```text\nhttps://fenced-code.example/\n```',
        ].join('\n\n'),
        explanation: [
            '![Explanation image](https://images.example.com/explanation.png)',
            'Explanation first line\nExplanation second line',
            "Use 'config.json' with `printf '%s\\n' 'hello'`.",
            "[Explanation 'guide'](https://example.com/search?q='explanation')",
            "```sh\nprintf '%s\\n' 'hello'\n```",
            'Read the [Guide](https://example.com/guide).',
        ].join('\n\n'),
        command,
        safety: 'safe',
    },
    error: null,
    timestamp: 0,
};

createRoot(document.getElementById('root')!).render(
    <AiChatMessage
        entry={entry}
        onRunCommand={(text) => commands.push(text)}
    />,
);
