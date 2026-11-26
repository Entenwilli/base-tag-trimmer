import {
	Notice,
	Plugin,
} from 'obsidian';
import { EditorView, ViewUpdate, ViewPlugin } from "@codemirror/view";


const BASE_PILL_SELECTOR =
	'.bases-metadata-value[data-property-type="tags" i] .multi-select-pill-content span';

const BASE_TAG_LINK_SELECTOR =
	'.bases-table a.tag, .bases-table-container a.tag, .value-list-container a.tag, a.tag[href^="#"]';

const BASE_TAG_SELECTOR = `${BASE_PILL_SELECTOR}, ${BASE_TAG_LINK_SELECTOR}`;

declare module "obsidian" {
	interface MetadataCache {
		getTags(): Record<string, number>;
	}
}

export default class BaseTagTrimmer extends Plugin {
	private documentAppliers = new Map<Document, BaseTagApplier>();

	async onload() {
		this.registerEditorExtension(extension);

		this.registerEvent(
			this.app.workspace.on("window-open", (workspaceWindow) => {
				this.startDocumentAppliers(workspaceWindow.doc);
			}),
		);
		this.registerEvent(
			this.app.workspace.on("window-close", (workspaceWindow) => {
				this.stopDocumentAppliers(workspaceWindow.doc);
			}),
		);
		this.app.workspace.onLayoutReady(() => {
			this.reload();
		});
	}

	reload() {
		this.startDocumentAppliers(document);
		this.app.workspace.iterateAllLeaves((leaf) => {
			this.startDocumentAppliers(leaf.getContainer().doc);
		});
	}

	onunload() { }

	private startDocumentAppliers(doc: Document): void {
		if (this.documentAppliers.has(doc)) {
			return;
		}
		const applier = new BaseTagApplier();
		this.documentAppliers.set(doc, applier);
		applier.start(doc.body);
	}

	private stopDocumentAppliers(doc: Document): void {
		this.documentAppliers.get(doc)?.stop();
		this.documentAppliers.delete(doc);
	}
}

export class BaseTagApplier {
	private observer?: MutationObserver;
	private frameWindow: Window = window;
	private pendingNodes = new Set<ParentNode>();
	private flushHandle: number | null = null;

	private apply(root: ParentNode = document.body): void {
		const tags: HTMLElement[] = [];
		root.querySelectorAll<HTMLElement>(BASE_TAG_SELECTOR).forEach((el) => tags.push(el));

		for (const el of tags) {
			const replacement = el.innerText.slice(el.innerText.lastIndexOf("/") + 1);
			el.innerText = replacement;
		}
	}

	start(root: ParentNode = document.body) {
		this.stop();
		this.frameWindow = (root as Node).ownerDocument?.defaultView ?? window;
		this.apply(root);
		this.observer = new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				this.handleMutation(mutation);
			}
		})
		this.observer.observe(root, { childList: true, subtree: true, characterData: true });
	}

	stop() {
		this.observer?.disconnect();
		this.observer = undefined;
	}
	private handleMutation(mutation: MutationRecord): void {
		if (mutation.type === "characterData") {
			const parent = mutation.target.parentNode;
			if (parent) {
				this.scheduleApply(parent);
			}
			return;
		}

		mutation.addedNodes.forEach((node) => {
			if (
				node.instanceOf(HTMLElement) ||
				node.instanceOf(DocumentFragment)
			) {
				this.scheduleApply(node);
			}
		});
	}

	private scheduleApply(target: ParentNode): void {
		this.pendingNodes.add(target);
		if (this.flushHandle !== null) {
			return;
		}
		const requestId = this.frameWindow.requestAnimationFrame(() => {
			this.flushHandle = null;
			const nodes = Array.from(this.pendingNodes);
			this.pendingNodes.clear();
			for (const node of nodes) {
				this.apply(node);
			}
		});
		this.flushHandle = requestId;
		if (this.pendingNodes.size === 0) {
			this.flushHandle = null;
		}
	}
}


export function apply(domElement: HTMLElement): void {
	const nodes = Array.from(domElement.querySelectorAll(BASE_TAG_SELECTOR));
	for (const node in nodes) {
		console.log(node);
	}
}

export const extension = ViewPlugin.fromClass(
	class {
		constructor(view: EditorView) {
			apply(view.dom as unknown as HTMLElement);
		}

		update(update: ViewUpdate) {

			apply(update.view.dom as unknown as HTMLElement);
		}
	}
);
