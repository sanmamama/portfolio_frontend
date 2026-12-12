import DOMPurify from 'dompurify';

const purifier = DOMPurify(window);
const svgNamespace = 'http://www.w3.org/2000/svg';
const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const svgTags = new Set([
    'svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline',
    'text', 'tspan', 'title', 'desc', 'defs', 'lineargradient', 'radialgradient',
    'stop', 'clippath', 'mask', 'marker',
]);
const animationTags = ['animate', 'animatemotion', 'animatetransform', 'set'];
const paintAttributes = new Set(['fill', 'stroke', 'color', 'stop-color']);
const animatedAttributes = new Set([
    ...paintAttributes, 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
    'width', 'height', 'd', 'points', 'opacity', 'fill-opacity', 'stroke-opacity',
    'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'visibility', 'font-size',
]);
const svgAttributes = new Set([
    ...animatedAttributes, 'id', 'class', 'role', 'aria-label', 'aria-labelledby',
    'aria-describedby', 'aria-hidden', 'viewbox', 'preserveaspectratio', 'transform',
    'pathlength', 'fill-rule', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
    'vector-effect', 'text-anchor', 'dominant-baseline', 'dx', 'dy', 'rotate',
    'font-family', 'font-weight', 'textlength', 'lengthadjust', 'offset', 'stop-opacity',
    'gradientunits', 'gradienttransform', 'spreadmethod', 'fx', 'fy', 'fr',
    'clip-path', 'clip-rule', 'clippathunits', 'mask', 'maskunits', 'maskcontentunits',
    'marker-start', 'marker-mid', 'marker-end', 'markerunits', 'markerwidth',
    'markerheight', 'refx', 'refy', 'orient',
]);
const referenceAttributes = new Set(['clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end']);
const timingAttributes = new Set([
    'begin', 'end', 'dur', 'min', 'max', 'repeatcount', 'repeatdur', 'restart', 'fill',
]);
const valueAttributes = new Set(['from', 'to', 'by', 'values']);
const interpolationAttributes = new Set(['calcmode', 'keytimes', 'keysplines', 'additive', 'accumulate']);
const animationAttributes = new Set([
    ...timingAttributes, ...valueAttributes, ...interpolationAttributes,
    'attributename', 'type', 'path', 'keypoints', 'rotate',
]);
const embedAttributes = ['allow', 'allowfullscreen', 'loading', 'referrerpolicy'];
const localReference = /^url\(#[\w-]+\)$/i;
const colorValue = /^(?:[a-z]+|#[\da-f]{3,8}|(?:rgba?|hsla?)\([\d.%,+\s/-]+\))$/i;
const clockValue = /^[+-]?\s*(?:\d+:\d{2}(?::\d{2})?(?:\.\d+)?|(?:\d+(?:\.\d+)?|\.\d+)(?:h|min|ms|s)?)$|^indefinite$/;

function isAnimationAttributeAllowed(node, tag, name, value) {
    if (timingAttributes.has(name)) {
        if (name === 'fill') return value === 'freeze' || value === 'remove';
        // Allow clock offsets, without document event or ID references.
        if (name === 'begin' || name === 'end') {
            return value.split(';').every(offset => clockValue.test(offset.trim()));
        }
        return true;
    }
    if (name === 'attributename') return tag !== 'animatemotion';
    if (valueAttributes.has(name)) {
        const target = node.getAttribute('attributeName')?.trim();
        return !paintAttributes.has(target) ||
            value.split(';').every(color => colorValue.test(color.trim()));
    }
    return (tag !== 'set' && interpolationAttributes.has(name)) ||
        (tag === 'animatetransform' && name === 'type') ||
        (tag === 'animatemotion' && ['path', 'keypoints', 'rotate'].includes(name));
}

purifier.addHook('uponSanitizeElement', (node, { tagName }) => {
    if (node.namespaceURI !== svgNamespace) {
        // SVG integration points such as desc can contain elements parsed as HTML.
        if (node.nodeType === 1 && Element.prototype.closest.call(node, 'svg')) {
            Element.prototype.remove.call(node);
        }
        return;
    }
    if (svgTags.has(tagName)) return;

    if (animationTags.includes(tagName)) {
        const rootSvg = node.closest('svg');
        const player = rootSvg?.closest('.svg-player');
        const target = node.getAttribute('attributeName')?.trim();
        const hasSafeTarget = tagName === 'animatemotion' ||
            (tagName === 'animatetransform' ? target === 'transform' : animatedAttributes.has(target));
        if (player?.namespaceURI === htmlNamespace && hasSafeTarget) return;
    }
    node.remove();
});

purifier.addHook('uponSanitizeAttribute', (node, data) => {
    if (node.namespaceURI !== svgNamespace) return;
    const { attrName, attrValue } = data;

    const tag = node.localName.toLowerCase();
    if (animationTags.includes(tag)) {
        data.keepAttr = isAnimationAttributeAllowed(node, tag, attrName, attrValue);
    } else if (paintAttributes.has(attrName)) {
        data.keepAttr = colorValue.test(attrValue) || localReference.test(attrValue);
    } else if (referenceAttributes.has(attrName)) {
        data.keepAttr = attrValue === 'none' || localReference.test(attrValue);
    } else {
        data.keepAttr = svgAttributes.has(attrName);
    }
});

export function sanitizeArticleHtml(html) {
    return purifier.sanitize(html, {
        ADD_TAGS: ['iframe', ...animationTags],
        ADD_ATTR: (name, tag) => embedAttributes.includes(name) ||
            (animationTags.includes(tag) && animationAttributes.has(name)),
    });
}

export function sanitizeArticleToc(html) {
    return purifier.sanitize(html, { FORBID_TAGS: animationTags });
}
