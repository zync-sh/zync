import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    statSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type TestContext, test } from 'node:test';

const root = process.cwd();
const bundler = path.join(root, 'scripts/ci/bundle-appimage-freetype.sh');

/** Build real ELF fixtures so the test checks runtime lookup, SONAME symlinks and failures. */
function fixture(t: TestContext) {
    const work = mkdtempSync(path.join(tmpdir(), 'zync fonts with spaces-'));
    t.after(() => rmSync(work, { recursive: true, force: true }));
    const app = path.join(work, 'AppDir');
    const library = path.join(app, 'usr/lib');
    const build = path.join(work, 'build');
    mkdirSync(library, { recursive: true });
    mkdirSync(build);
    writeFileSync(path.join(build, 'font.c'), 'int zync_font_fixture(void) { return 211; }\n');
    execFileSync('cc', [
        '-shared',
        '-fPIC',
        '-Wl,-soname,libfreetype.so.6',
        '-o',
        path.join(build, 'libfreetype.so.6.18.1'),
        path.join(build, 'font.c'),
    ]);
    symlinkSync('libfreetype.so.6.18.1', path.join(build, 'libfreetype.so.6'));
    writeFileSync(
        path.join(build, 'web.c'),
        'extern int zync_font_fixture(void); int main(void) { return zync_font_fixture() == 211 ? 0 : 1; }\n',
    );
    execFileSync('cc', [
        path.join(build, 'web.c'),
        `-L${build}`,
        '-Wl,-rpath,$ORIGIN',
        '-Wl,-l:libfreetype.so.6',
        '-o',
        path.join(library, 'libwebkit2gtk-4.1.so.0'),
    ]);
    const copyright = path.join(build, 'copyright');
    writeFileSync(copyright, 'FreeType fixture license\n');
    return { app, library, build, copyright };
}

test('AppImage bundles a self-contained FreeType SONAME and license that the runtime can load', {
    skip: process.platform !== 'linux',
}, (t) => {
    const { app, library, build, copyright } = fixture(t);
    const source = path.join(build, 'libfreetype.so.6');
    const existing = path.join(build, 'existing-host-library');
    writeFileSync(existing, 'do not overwrite the host library');
    symlinkSync(existing, path.join(library, 'libfreetype.so.6'));
    execFileSync('bash', [bundler, app, source, copyright]);
    const packaged = path.join(library, 'libfreetype.so.6');
    assert.equal(
        realpathSync(packaged),
        packaged,
        'the runtime must not link back to the build host',
    );
    assert.deepEqual(readFileSync(packaged), readFileSync(source));
    assert.equal(statSync(packaged).mode & 0o777, 0o644);
    assert.equal(readFileSync(existing, 'utf8'), 'do not overwrite the host library');
    assert.equal(
        readFileSync(path.join(app, 'usr/share/doc/zync/freetype-copyright'), 'utf8'),
        'FreeType fixture license\n',
    );
    rmSync(build, { recursive: true });
    execFileSync(path.join(library, 'libwebkit2gtk-4.1.so.0'), [], {
        env: { ...process.env, LD_LIBRARY_PATH: library },
    });
});

test('AppImage font packaging refuses a missing license, wrong SONAME or wrong architecture', {
    skip: process.platform !== 'linux',
}, (t) => {
    const { app, library, build, copyright } = fixture(t);
    const packaged = path.join(library, 'libfreetype.so.6');
    writeFileSync(packaged, 'existing runtime');
    const wrongArchitecture = path.join(build, 'wrong-architecture.so');
    const foreign = readFileSync(path.join(build, 'libfreetype.so.6'));
    foreign.writeUInt16LE(foreign.readUInt16LE(18) === 62 ? 183 : 62, 18);
    writeFileSync(wrongArchitecture, foreign);
    for (const [source, license] of [
        [path.join(build, 'libfreetype.so.6'), path.join(build, 'missing-license')],
        [path.join(library, 'libwebkit2gtk-4.1.so.0'), copyright],
        [wrongArchitecture, copyright],
    ]) {
        assert.throws(() =>
            execFileSync('bash', [bundler, app, source, license], { stdio: 'pipe' }),
        );
        assert.equal(readFileSync(packaged, 'utf8'), 'existing runtime');
    }
});

test('AppImage repacking resolves file overrides before changing directories and preserves defaults', {
    skip: process.platform !== 'linux',
}, (t) => {
    const work = mkdtempSync(path.join(tmpdir(), 'zync override paths with spaces-'));
    t.after(() => rmSync(work, { recursive: true, force: true }));
    const scripts = path.join(work, 'scripts');
    mkdirSync(scripts);
    const repacker = path.join(scripts, 'fix-appimage-wayland.sh');
    writeFileSync(repacker, readFileSync(path.join(root, 'scripts/ci/fix-appimage-wayland.sh')));
    const library = path.join(work, 'font runtime.so');
    const copyright = path.join(work, 'font copyright');
    const capture = path.join(work, 'overrides');
    writeFileSync(library, 'runtime fixture');
    writeFileSync(copyright, 'license fixture');
    writeFileSync(
        path.join(work, 'input.AppImage'),
        '#!/usr/bin/env bash\nset -eu\nmkdir -p squashfs-root\n',
    );
    writeFileSync(
        path.join(scripts, 'bundle-appimage-freetype.sh'),
        '#!/usr/bin/env bash\nset -eu\nprintf "%s\\0" "$@" > "$ZYNC_OVERRIDE_CAPTURE"\n' +
            'if [[ -n "$2" ]]; then test -f "$2"; fi\n' +
            'if [[ -n "$3" ]]; then test -f "$3"; fi\n',
    );
    writeFileSync(
        path.join(scripts, 'appimagetool'),
        '#!/usr/bin/env bash\nset -eu\nprintf "repacked\\n" > "$2"\n',
        { mode: 0o755 },
    );
    const output = path.join(work, 'output.AppImage');
    for (const overrides of [
        ['font runtime.so', 'font copyright'],
        [library, copyright],
        ['', 'font copyright'],
        ['font runtime.so', ''],
        ['', ''],
        [],
    ]) {
        execFileSync('bash', [repacker, 'input.AppImage', output, ...overrides], {
            cwd: work,
            env: {
                ...process.env,
                PATH: `${scripts}:${process.env.PATH ?? ''}`,
                ZYNC_OVERRIDE_CAPTURE: capture,
            },
        });
        const forwarded = readFileSync(capture, 'utf8').split('\0').slice(0, -1);
        assert.deepEqual(forwarded.slice(1), [
            overrides[0] ? library : '',
            overrides[1] ? copyright : '',
        ]);
        assert.equal(readFileSync(output, 'utf8'), 'repacked\n');
    }
});
