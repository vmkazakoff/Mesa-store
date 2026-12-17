const { Plugin, setIcon } = require("obsidian");

const WIDE_CLASS = "mesa-layout-wide";
const SHOW_LEFT_CLASS = "mesa-layout-show-left-expand";
const WIDTH_BTN_CLASS = "mesa-layout-width-button";
const LEFT_BTN_CLASS = "mesa-layout-left-expand";
const LOCKED_CLASS = "mesa-layout-locked";

module.exports = class MesaLayoutPlugin extends Plugin {
	async onload() {
		this.wide = false;
		this.syncTimer = 0;
		const stored = await this.loadData();
		this.wide = Boolean(stored?.wide);

		this.addCommand({
			id: "toggle-wide-panel",
			name: "Развернуть правую панель на всю ширину или вернуть центр",
			callback: () => void this.toggleWide(),
		});

		this.widthButtonEl = this.makeButton(WIDTH_BTN_CLASS, () => void this.toggleWide());
		this.leftButtonEl = this.makeButton(`mod-left ${LEFT_BTN_CLASS}`, () => {
			this.app.workspace.leftSplit.expand();
		});
		this.leftButtonEl.setAttribute("aria-label", "Развернуть левую панель");
		setIcon(this.leftButtonEl.querySelector(".clickable-icon"), "sidebar-toggle-button-icon");

		this.patchRight();
		this.app.workspace.onLayoutReady(() => {
			this.observeLeft();
			this.applyWide();
		});
		this.registerEvent(this.app.workspace.on("layout-change", () => this.scheduleSync()));
		this.registerDomEvent(window, "resize", () => this.scheduleSync());
	}

	onunload() {
		this.unpatchRight();
		this.leftObserver?.disconnect();
		window.clearTimeout(this.syncTimer);
		activeDocument.body.classList.remove(WIDE_CLASS, SHOW_LEFT_CLASS);
		this.widthButtonEl?.remove();
		this.leftButtonEl?.remove();
		activeDocument.querySelector(`.sidebar-toggle-button.mod-right.${LOCKED_CLASS}`)?.classList.remove(LOCKED_CLASS);
		this.app.workspace.requestResize?.();
	}

	async toggleWide() {
		await this.setWide(!this.wide);
	}

	async setWide(wide) {
		if (this.wide === wide) {
			return;
		}
		if (wide && this.app.workspace.rightSplit?.collapsed) {
			this.app.workspace.rightSplit.expand();
		}
		this.wide = wide;
		this.applyWide();
		await this.saveData({ wide: this.wide });
	}

	applyWide() {
		activeDocument.body.classList.toggle(WIDE_CLASS, this.wide);
		const iconEl = this.widthButtonEl.querySelector(".clickable-icon");
		setIcon(iconEl, this.wide ? "arrow-right-to-line" : "arrow-left-from-line");
		this.widthButtonEl.setAttribute(
			"aria-label",
			this.wide ? "Вернуть центральную панель" : "Развернуть правую панель на всю ширину"
		);
		this.scheduleSync();
		this.app.workspace.requestResize?.();
	}

	makeButton(extraClass, onClick) {
		const buttonEl = activeDocument.createElement("div");
		buttonEl.className = `sidebar-toggle-button ${extraClass}`;
		buttonEl.setAttribute("role", "button");
		buttonEl.tabIndex = 0;
		buttonEl.createDiv({ cls: "clickable-icon" });
		buttonEl.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			onClick();
		});
		return buttonEl;
	}

	patchRight() {
		const right = this.app.workspace.rightSplit;
		if (!right || this.rightPatched) {
			return;
		}
		this.rightCollapse = right.collapse.bind(right);
		this.rightToggle = right.toggle.bind(right);
		right.collapse = () => {
			if (!this.wide) {
				this.rightCollapse();
			}
			this.scheduleSync();
		};
		right.toggle = () => {
			if (!this.wide || right.collapsed) {
				this.rightToggle();
			}
			this.scheduleSync();
		};
		this.rightPatched = true;
	}

	unpatchRight() {
		const right = this.app.workspace.rightSplit;
		if (!right || !this.rightPatched) {
			return;
		}
		right.collapse = this.rightCollapse;
		right.toggle = this.rightToggle;
		this.rightPatched = false;
	}

	observeLeft() {
		const leftEl = this.app.workspace.leftSplit?.containerEl;
		if (!leftEl || this.leftObserver) {
			return;
		}
		this.leftObserver = new MutationObserver(() => this.scheduleSync());
		this.leftObserver.observe(leftEl, { attributes: true, attributeFilter: ["class"] });
		this.register(() => this.leftObserver?.disconnect());
	}

	scheduleSync() {
		window.clearTimeout(this.syncTimer);
		this.syncTimer = window.setTimeout(() => this.sync(), 0);
	}

	sync() {
		const rightOpen = !this.app.workspace.rightSplit?.collapsed;
		const leftCollapsed = Boolean(this.app.workspace.leftSplit?.collapsed);
		const showLeft = this.wide && leftCollapsed;
		activeDocument.body.classList.toggle(SHOW_LEFT_CLASS, showLeft);

		const rightHeader = this.header("mod-right-split");
		if (this.wide && rightHeader) {
			if (rightHeader.firstChild !== this.leftButtonEl) {
				rightHeader.insertBefore(this.leftButtonEl, rightHeader.firstChild);
			}
		} else {
			this.leftButtonEl.remove();
		}

		if (!rightOpen || !rightHeader) {
			this.widthButtonEl.remove();
		} else {
			const rightToggle = rightHeader.querySelector(".sidebar-toggle-button.mod-right");
			if (rightToggle) {
				if (this.widthButtonEl.nextSibling !== rightToggle || this.widthButtonEl.parentElement !== rightHeader) {
					rightHeader.insertBefore(this.widthButtonEl, rightToggle);
				}
			} else if (this.widthButtonEl.parentElement !== rightHeader) {
				rightHeader.appendChild(this.widthButtonEl);
			}
		}

		const rightToggle = activeDocument.querySelector(".workspace .sidebar-toggle-button.mod-right");
		if (rightToggle) {
			const locked = this.wide && rightOpen;
			rightToggle.classList.toggle(LOCKED_CLASS, locked);
			rightToggle.setAttribute("aria-disabled", locked ? "true" : "false");
		}
	}

	header(splitClass) {
		const splitEl = activeDocument.querySelector(`.workspace > .workspace-split.${splitClass}`);
		return splitEl?.querySelector(".workspace-tabs.mod-top .workspace-tab-header-container")
			?? splitEl?.querySelector(".workspace-tab-header-container")
			?? null;
	}
};
