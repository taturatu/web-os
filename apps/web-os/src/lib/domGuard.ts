// domGuard: protect React from browser translation (Google Translate etc.).
//
// Chrome's page translation rewrites text nodes by wrapping them in
// <font style="vertical-align: inherit;"> elements, which moves the text
// node under a new parent. React later tries removeChild(textNode) on the
// ORIGINAL parent and throws NotFoundError, unmounting the whole tree
// (white screen). Reproduced in i18n-translate-mech.mjs (design doc §6).
//
// The guard makes the three mutation methods tolerant of nodes that a
// translator has already moved/removed, so translation keeps working and
// React never crashes. Install BEFORE the first React render (main.tsx).
let installed = false;

export function installDomGuard(): void {
  if (installed || typeof Node === "undefined") return;
  installed = true;
  const proto = Node.prototype;

  const origRemoveChild = proto.removeChild;
  proto.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      // Translator already moved/removed it: nothing to do, do not throw.
      return child;
    }
    return origRemoveChild.call(this, child) as T;
  };

  const origInsertBefore = proto.insertBefore;
  proto.insertBefore = function <T extends Node>(node: T, child: Node | null): T {
    if (child && child.parentNode !== this) {
      // Reference node was moved by a translator: append instead of throwing.
      return this.appendChild(node) as T;
    }
    return origInsertBefore.call(this, node, child) as T;
  };

  const origReplaceChild = proto.replaceChild;
  proto.replaceChild = function <T extends Node>(node: Node, child: T): T {
    if (child.parentNode !== this) {
      this.appendChild(node);
      return child;
    }
    return origReplaceChild.call(this, node, child) as T;
  };
}
