import { useMemo, useRef } from 'react';
import { fireEvent, render, within } from '@testing-library/react';
import ArticleSvgPlayers from './ArticleSvgPlayers';
import { sanitizeArticleHtml, sanitizeArticleToc } from './sanitizeArticleHtml';

const playerHtml = (name) => `
    <div class="svg-player">
        <svg viewBox="0 0 400 150" aria-label="${name}">
            <g>
                <rect width="10" height="20" rx="2"/>
                <circle cx="0" cy="20" r="2">
                    <animate attributeName="cx" from="0" to="20" dur="1.5s" repeatCount="indefinite"/>
                    <set attributeName="fill" to="#fff" begin="1s" fill="freeze"/>
                </circle>
                <ellipse rx="5" ry="5"><animateMotion path="M 0 0 H 10" dur="2s"/></ellipse>
                <line x2="20"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="2s"/></line>
                <path d="M 0 0 H 10"/>
                <polygon points="0,0 1,1 2,0"/>
                <polyline points="0,0 1,1"/>
                <text text-anchor="middle"><tspan>Client</tspan></text>
            </g>
        </svg>
    </div>`;

function parseBody(html) {
    const body = document.createElement('div');
    body.innerHTML = html;
    return body;
}

test('SVG図形とSMILの名前空間、要素名、属性を保持する', () => {
    const body = parseBody(sanitizeArticleHtml(playerHtml('通信')));
    const svg = body.querySelector('svg');
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 400 150');
    expect([...svg.querySelectorAll('*')].map(node => node.localName)).toEqual([
        'g', 'rect', 'circle', 'animate', 'set', 'ellipse', 'animateMotion', 'line',
        'animateTransform', 'path', 'polygon', 'polyline', 'text', 'tspan',
    ]);
    expect(svg.querySelector('animate')).toHaveAttribute('attributeName', 'cx');
    expect(svg.querySelector('animate')).toHaveAttribute('repeatCount', 'indefinite');
    expect(svg.querySelector('set')).toHaveAttribute('to', '#fff');
    expect(svg.querySelector('set')).toHaveAttribute('fill', 'freeze');
    expect(svg.querySelector('animateMotion')).toHaveAttribute('path', 'M 0 0 H 10');
    expect(svg.querySelector('animateTransform')).toHaveAttribute('type', 'rotate');
});

test('SVGのスクリプトや外部参照、危険なSMILの変更先を除去する', () => {
    const body = parseBody(sanitizeArticleHtml(`
        <div class="svg-player" onclick="alert(1)">
            <svg onload="alert(1)">
                <script>alert(1)</script>
                <foreignObject><iframe src="https://example.com/a"></iframe></foreignObject>
                <desc><iframe src="https://example.com/b"></iframe></desc>
                <image href="https://example.com/image.png"/>
                <use href="https://example.com/shape.svg#shape"/>
                <rect fill="url(https://example.com/paint)" style="fill:url(https://example.com/style)">
                    <animate attributeName="href" to="javascript:alert(1)"/>
                    <set attributeName="style" to="fill:url(https://example.com/set)"/>
                    <set attributeName="fill" to="url(https://example.com/set)"/>
                    <animate attributeName="stroke" values="red; url(https://example.com/stroke)"
                        begin="outside.click" href="#outside"/>
                    <animate attributeName="opacity" from="0" to="1" />
                </rect>
            </svg>
        </div>
        <svg><circle><animate attributeName="cx" to="1"/></circle></svg>
        <p><a href="/blog/1">既存リンク</a></p>
        <input type="number" min="0" max="10">
        <iframe src="https://example.com/embed" allowfullscreen></iframe>
    `));
    expect(body.querySelector('svg script, svg foreignObject, svg iframe, svg image, svg use')).toBeNull();
    expect(body.querySelector('[onload], [onclick], svg [href], svg [style]')).toBeNull();
    expect(body.querySelector('rect')).not.toHaveAttribute('fill');
    expect(body.querySelector('set')).not.toHaveAttribute('to');
    expect(body.querySelector('animate[attributeName="stroke"]')).not.toHaveAttribute('values');
    expect(body.querySelector('animate[attributeName="stroke"]')).not.toHaveAttribute('begin');
    expect([...body.querySelectorAll('animate, set')].map(node => node.getAttribute('attributeName')))
        .toEqual(['fill', 'stroke', 'opacity']);
    expect(body.querySelector('a')).toHaveAttribute('href', '/blog/1');
    expect(body.querySelector('input')).toHaveAttribute('min', '0');
    expect(body.querySelector('input')).toHaveAttribute('max', '10');
    expect(body.querySelector('iframe')).toHaveAttribute('allowfullscreen');
    expect(parseBody(sanitizeArticleToc(playerHtml('目次'))).querySelector('animate, animateMotion, animateTransform, set'))
        .toBeNull();
});

function Article({ html, likes = 0 }) {
    const bodyRef = useRef(null);
    const bodyHtml = useMemo(() => ({ __html: sanitizeArticleHtml(html) }), [html]);
    return (
        <>
            <div ref={bodyRef} dangerouslySetInnerHTML={bodyHtml} />
            <ArticleSvgPlayers bodyRef={bodyRef} bodyHtml={bodyHtml.__html} />
            <span>{likes}</span>
        </>
    );
}

test('各タイムラインの操作、再レンダリング、本文の切り替えとアンマウントを扱う', () => {
    const timelines = new WeakMap();
    const methods = {
        pauseAnimations() { timelines.get(this).paused = true; },
        unpauseAnimations() { timelines.get(this).paused = false; },
        setCurrentTime(time) { timelines.get(this).time = time; },
        getCurrentTime() { return timelines.get(this).time; },
        animationsPaused() { return timelines.get(this).paused; },
    };
    for (const [name, implementation] of Object.entries(methods)) {
        SVGSVGElement.prototype[name] = function (...args) {
            if (!timelines.has(this)) timelines.set(this, { paused: false, time: 1 });
            return implementation.apply(this, args);
        };
    }
    try {
        const html = playerHtml('通信') + playerHtml('排他制御') + `
            <div class="svg-player"><svg><circle r="4"/></svg></div>
            <svg><circle r="4"/></svg>`;
        const article = render(<Article html={html} />);
        const [first, second, wrappedStaticSvg, staticSvg] = article.container.querySelectorAll('svg');
        expect(article.getAllByRole('group')).toHaveLength(2);
        expect(timelines.get(first)).toEqual({ paused: true, time: 0 });
        expect(timelines.get(second)).toEqual({ paused: true, time: 0 });
        expect(timelines.has(wrappedStaticSvg)).toBe(false);
        expect(timelines.has(staticSvg)).toBe(false);

        const controls = within(article.getByRole('group', { name: '通信' }));
        const secondControls = within(article.getByRole('group', { name: '排他制御' }));
        const click = name => fireEvent.click(controls.getByRole('button', { name, exact: true }));
        const playbackButton = controls.getByRole('button', { name: '再生' });
        expect(controls.getAllByRole('button')).toHaveLength(3);
        playbackButton.focus();
        fireEvent.click(playbackButton);
        expect(controls.getByRole('button', { name: '一時停止' })).toBe(playbackButton);
        expect(playbackButton).toHaveFocus();
        expect(secondControls.getByRole('button', { name: '再生' })).toBeInTheDocument();
        first.setCurrentTime(0.75);
        click('一時停止');
        expect(timelines.get(first)).toEqual({ paused: true, time: 0.75 });
        expect(controls.getByRole('button', { name: '再生' })).toBe(playbackButton);
        click('再生');
        expect(timelines.get(first)).toEqual({ paused: false, time: 0.75 });

        article.rerender(<Article html={html} likes={1} />);
        expect(article.container.querySelector('svg')).toBe(first);
        expect(timelines.get(first)).toEqual({ paused: false, time: 0.75 });
        click('リセット');
        expect(timelines.get(first)).toEqual({ paused: false, time: 0 });
        first.setCurrentTime(0.5);
        click('一時停止');
        click('リセット');
        expect(timelines.get(first)).toEqual({ paused: true, time: 0 });
        click('再生');
        first.setCurrentTime(0.5);
        click('停止');
        expect(timelines.get(first)).toEqual({ paused: true, time: 0 });
        expect(controls.getByRole('button', { name: '再生' })).toBe(playbackButton);
        expect(timelines.get(second)).toEqual({ paused: true, time: 0 });

        click('再生');
        article.rerender(<Article html={playerHtml('次の記事')} />);
        const next = article.container.querySelector('svg');
        expect(next).not.toBe(first);
        expect(timelines.get(first).paused).toBe(true);
        expect(timelines.get(next)).toEqual({ paused: true, time: 0 });
        fireEvent.click(within(article.getByRole('group')).getByRole('button', { name: '再生' }));
        article.unmount();
        expect(timelines.get(next).paused).toBe(true);
        expect(article.queryByRole('group')).toBeNull();
    } finally {
        for (const name of Object.keys(methods)) delete SVGSVGElement.prototype[name];
    }
});
