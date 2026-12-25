import { mockIPC } from '@tauri-apps/api/mocks';
import { createRoot } from 'react-dom/client';

import { useAgentRunStore } from '../../src/ai/store/agentRunStore';
import type { ConversationMessage } from '../../src/ai/types/agent';
import { ConversationThread } from '../../src/components/ai/ConversationThread';
import '../../src/index.css';

const messages: ConversationMessage[] = Array.from({ length: 205 }, (_, index) => ({
    type: index % 10 === 0 ? 'thinking' : 'user',
    id: `fixture-${index}`,
    text: `Fixture message ${index}`,
}));
messages[5] = {
    type: 'tool-call',
    id: 'fixture-5',
    toolCallId: 'old-tool',
    toolName: 'read_file',
    input: { path: '/fixture/old' },
    output: 'Complete historical output',
    status: 'done',
};
messages[203] = {
    type: 'tool-call',
    id: 'fixture-203',
    toolCallId: 'completed-tool',
    toolName: 'read_file',
    input: { path: '/fixture/recent' },
    output: 'A line of completed output\n'.repeat(30),
    status: 'done',
};
messages[204] = {
    type: 'tool-call',
    id: 'fixture-204',
    toolCallId: 'live-tool',
    toolName: 'run_command',
    input: { command: 'fixture command' },
    output: 'First fragment',
    status: 'running',
};
const params = new URLSearchParams(location.search);
const thinking = params.has('thinking');
const done = params.has('done');
if (thinking) {
    mockIPC(() => {}, { shouldMockEvents: true });
    messages[204] = {
        id: 'fixture-204',
        type: 'thinking',
        text: Array.from({ length: 24 }, (_, i) => `- Reasoning step ${i}`).join('\n'),
    };
} else if (done) {
    // A wide first column forces the remaining cells to wrap after Markdown loads.
    messages[204] = {
        id: 'fixture-204',
        type: 'done',
        success: true,
        summary: [
            '| Step | Result |',
            '| --- | --- |',
            `| ${'W'.repeat(50)} | Complete |`,
            ...Array.from(
                { length: 24 },
                (_, i) =>
                    `| Summary step ${i} | Successfully completed the requested operation without errors. |`,
            ),
        ].join('\n'),
    };
    // A previous summary can grow above the viewport and shift the browser's scroll anchor.
    messages[110] = { ...messages[204], id: 'fixture-110' };
}
useAgentRunStore.setState({
    conversations: { fixture: messages },
    activeRunIds: { fixture: done ? null : 'fixture-run' },
});
Object.assign(window, {
    conversationFixture: {
        append(chunk = ' and final fragment') {
            useAgentRunStore.getState().appendToolOutput('fixture', 'live-tool', chunk);
        },
        count() {
            return useAgentRunStore.getState().conversations.fixture.length;
        },
        finishRun() {
            // Finishing removes twelve reasoning bubbles and adds one summary, leaving one page.
            useAgentRunStore.setState({ conversations: { fixture: messages.slice(0, 111) } });
            const store = useAgentRunStore.getState();
            store.clearThinking('fixture', 'fixture');
            store.addDone('fixture', true, 'Finished fixture run', []);
        },
    },
});
createRoot(document.getElementById('root')!).render(
    <div className="flex h-full flex-col">
        <ConversationThread
            scope="fixture"
            activeRunId={thinking ? 'fixture-run' : null}
        />
    </div>,
);
