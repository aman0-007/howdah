export const $ = (id) => document.getElementById(id);

/** Builds an element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key in node && key !== 'role') node[key] = value;
        else node.setAttribute(key, value);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
}

export function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
}

export function toast(message, type = 'success') {
    const host = $('toasts');
    while (host.children.length >= 3) host.firstChild.remove();
    const node = el('div', { className: `toast ${type}`, textContent: message });
    node.addEventListener('click', () => node.remove());
    host.append(node);
    // Re-opening puts the toasts back above any dialog that opened since.
    if (host.showPopover) {
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover();
    }
    setTimeout(() => node.remove(), type === 'error' ? 7000 : 3500);
}

export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // Clipboard API is unavailable over plain http, e.g. from a phone on the LAN.
        const area = el('textarea', { value: text, className: 'offscreen' });
        (document.querySelector('dialog[open]') || document.body).append(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) return toast('Could not copy. Select the text and copy it by hand.', 'error');
    }
    toast('Copied');
}

export const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
