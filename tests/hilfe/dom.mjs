// Minimaler DOM-Ersatz für Versuche
class El {
  constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.hidden = false; this.value = ''; this.checked = false; this.type = tag === 'input' ? 'text' : ''; this.disabled = false; this.required = false; this.inert = false; this.open = false; this.className = ''; this.textContent = ''; this.dataset = {}; this.style = {}; this.parentNode = null;
    this.classList = { toggle() {}, add() {}, remove() {} }; }
  addEventListener(n, f) { (this.listeners[n] ??= []).push(f); }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; if (k === 'type') this.type = v; if (k === 'name') this.name = v; }
  append(...k) { for (const x of k) { if (x instanceof El) x.parentNode = this; this.children.push(x); } }
  replaceChildren(...k) { this.children = []; this.append(...k); }
  contains(x) { return x === this || this.children.some(c => c instanceof El && c.contains(x)); }
  querySelectorAll() { return []; } querySelector() { return null; }
  scrollIntoView() {} focus() { globalThis.document.activeElement = this; } blur() { if (globalThis.document.activeElement === this) globalThis.document.activeElement = null; for (const f of this.listeners.blur ?? []) f({ target: this }); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  removeChild(x) { const i = this.children.indexOf(x); if (i < 0) throw new Error('NotFoundError'); this.children.splice(i, 1); x.parentNode = null; return x; }
  close() {} showModal() {}
  alle(pred, aus = []) { for (const c of this.children) if (c instanceof El) { if (pred(c)) aus.push(c); c.alle(pred, aus); } return aus; }
  feuere(n, e = {}) { return Promise.all((this.listeners[n] ?? []).map(f => f({ target: this, preventDefault() {}, ...e }))); }
  text() { return this.textContent + this.children.map(c => (c instanceof El ? c.text() : String(c))).join(' '); }
}
const meldung = new El('div');
globalThis.document = { createElement: t => new El(t), getElementById: () => meldung, querySelectorAll: () => [], querySelector: () => null, body: new El('body'), activeElement: null };
globalThis.window = { scrollTo() {} };
export { El, meldung };
