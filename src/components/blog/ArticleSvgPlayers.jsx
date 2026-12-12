import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const timelineMethods = [
    'pauseAnimations', 'unpauseAnimations', 'setCurrentTime', 'getCurrentTime', 'animationsPaused',
];
const animationSelector = 'animate, animateMotion, animateTransform, set';

function rewind(svg) {
    if (svg.getCurrentTime() !== 0) svg.setCurrentTime(0);
}

function SvgPlayerControls({ svg }) {
    const [paused, setPaused] = useState(() => svg.animationsPaused());

    const togglePlayback = () => {
        if (svg.animationsPaused()) {
            svg.unpauseAnimations();
        } else {
            svg.pauseAnimations();
        }
        setPaused(svg.animationsPaused());
    };

    const stop = () => {
        svg.pauseAnimations();
        rewind(svg);
        setPaused(true);
    };

    return (
        <div className="d-flex flex-wrap gap-2 my-2" role="group"
            aria-label={svg.getAttribute('aria-label') || 'SVGアニメーションの操作'}>
            <button type="button" className="btn btn-outline-secondary" onClick={togglePlayback}>
                {paused ? '再生' : '一時停止'}
            </button>
            <button type="button" className="btn btn-outline-secondary" onClick={stop}>停止</button>
            <button type="button" className="btn btn-outline-secondary"
                onClick={() => rewind(svg)}>リセット</button>
        </div>
    );
}

export default function ArticleSvgPlayers({ bodyRef, bodyHtml }) {
    const [players, setPlayers] = useState([]);

    useLayoutEffect(() => {
        const svgs = bodyRef.current?.querySelectorAll('.svg-player svg') || [];
        const mountedPlayers = [];

        for (const svg of svgs) {
            if (svg.ownerSVGElement || !svg.querySelector(animationSelector) ||
                !timelineMethods.every(method => typeof svg[method] === 'function')) {
                continue;
            }
            svg.pauseAnimations();
            svg.setCurrentTime(0);

            const controls = document.createElement('div');
            svg.after(controls);
            mountedPlayers.push({ svg, controls });
        }

        setPlayers(mountedPlayers);
        return () => {
            for (const { svg, controls } of mountedPlayers) {
                svg.pauseAnimations();
                controls.remove();
            }
        };
    }, [bodyRef, bodyHtml]);

    return players.map(({ svg, controls }, index) =>
        createPortal(<SvgPlayerControls svg={svg} />, controls, index)
    );
}
