import assert from 'node:assert/strict';

import type { Page } from 'playwright-core';

/** Exercise the real picker with the largest host inventory after the sidebar font resize. */
export async function checkConnectionPalette(page: Page) {
    const input = page.getByRole('combobox', { name: 'Command palette' });
    const list = page.getByRole('listbox');
    const options = list.getByRole('option');
    const selected = list.getByRole('option', { selected: true });

    /** Require a single mounted active descendant with the full inventory position. */
    async function checkSelection(position: number) {
        await selected.waitFor();
        assert.equal(await selected.getAttribute('aria-posinset'), String(position));
        assert.equal(await selected.getAttribute('aria-setsize'), '5000');
        const id = await input.getAttribute('aria-activedescendant');
        assert.ok(id);
        assert.equal(await selected.getAttribute('id'), id);
        assert.ok((await options.count()) < 50);
    }

    /** Open via the app event while clearing the previous sidebar click. */
    async function open() {
        await page.evaluate(() => {
            document.body.removeAttribute('data-opened');
            window.dispatchEvent(new CustomEvent('zync:open-command-palette'));
        });
        await input.waitFor();
        await checkSelection(1);
    }

    await open();
    await input.press('ArrowUp');
    await checkSelection(5000);
    await page.waitForFunction(() => {
        const list = document.querySelector('[role=listbox]')?.getBoundingClientRect();
        const row = document
            .querySelector('[role=option][aria-selected=true]')
            ?.getBoundingClientRect();
        return list && row && row.bottom <= list.bottom && row.top >= list.top;
    });
    await input.press('ArrowDown');
    await checkSelection(1);
    await input.press('End');
    await input.press('Control+p');
    await checkSelection(4999);
    await input.press('Enter');
    await page.waitForFunction(() => document.body.dataset.opened === 'demo-4998');

    await open();
    await list.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
    });
    const last = list.getByRole('option', { name: /Demo 4999/i });
    await last.waitFor();
    await checkSelection(1);
    await last.hover();
    await checkSelection(5000);
    await input.fill('no-matches');
    await list.getByText('No results found.').waitFor();
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    await input.press('Enter');
    await input.fill('SERVER-4250.invalid');
    await selected.waitFor();
    assert.equal(await options.count(), 1);
    assert.match(await selected.innerText(), /Demo 4250/i);
    assert.doesNotMatch(await selected.innerText(), /server-4250/i);
    await selected.click();
    await page.waitForFunction(() => document.body.dataset.opened === 'demo-4250');

    await open();
    await input.fill('>Open Local Terminal');
    await list.getByRole('option', { name: 'Open Local Terminal', selected: true }).waitFor();
    await input.clear();
    await checkSelection(1);
    for (let step = 0; step < 25; step++) {
        await input.press('ArrowDown');
    }
    await checkSelection(26);
    await input.press('Home');
    await checkSelection(1);
    await input.press('Escape');
    await input.waitFor({ state: 'detached' });

    await page.evaluate(() => {
        window.addEventListener(
            'zync:quick-pick-select',
            (event) => {
                document.body.dataset.picked = (event as CustomEvent).detail.selectedItem?.id;
            },
            { once: true },
        );
        window.dispatchEvent(
            new CustomEvent('zync:quick-pick', {
                detail: {
                    pluginId: 'fixture',
                    requestId: 'picker',
                    options: {},
                    items: [
                        { id: 'one', label: 'First' },
                        { id: 'two', label: 'Second' },
                    ],
                },
            }),
        );
    });
    await input.fill('second');
    await list.getByRole('option', { name: 'Second', selected: true }).waitFor();
    await input.press('Enter');
    await page.waitForFunction(() => document.body.dataset.picked === 'two');
    assert.equal(await page.locator('body').getAttribute('data-opened'), null);
}
