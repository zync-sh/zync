import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { PaneDivider } from '../../src/components/terminal/PaneDivider';

/** Publish the first preview only after the next move has updated the pending ratio. */
function DelayedPreview() {
    const sent = useRef<number[]>([]);
    const [preview, setPreview] = useState(0.5);
    const [committed, setCommitted] = useState<number[]>([]);
    return (
        <div
            data-pane-split
            style={{ position: 'relative', width: 400, height: 200 }}
        >
            <PaneDivider
                direction="horizontal"
                firstRatio={preview}
                style={{ position: 'absolute' }}
                onDrag={(ratio) => {
                    sent.current.push(ratio);
                    if (sent.current.length === 2) {
                        setPreview(sent.current[0]);
                    }
                }}
                onDragEnd={() => setCommitted([...sent.current])}
                onEqualize={() => {}}
            />
            <output>{JSON.stringify(committed)}</output>
        </div>
    );
}

createRoot(document.getElementById('root')!).render(<DelayedPreview />);
