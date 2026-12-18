import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import {
	type AggregatedIngredient,
	fetchShoppingTargets,
	sendShoppingList,
} from "../api.js";
import { formatShoppingList } from "../utils/shopping-list-text.js";

interface ShoppingListDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	items: AggregatedIngredient[];
}

function copyToClipboard(text: string): boolean {
	if (navigator.clipboard) {
		navigator.clipboard.writeText(text);
		return true;
	}
	const textarea = document.createElement("textarea");
	textarea.value = text;
	textarea.style.position = "fixed";
	textarea.style.opacity = "0";
	document.body.appendChild(textarea);
	textarea.select();
	const success = document.execCommand("copy");
	document.body.removeChild(textarea);
	return success;
}

export function ShoppingListDialog({
	open,
	onOpenChange,
	items,
}: ShoppingListDialogProps) {
	const [copied, setCopied] = useState(false);
	// Names the user unticked because they are already at home (salt, oil).
	const [unticked, setUnticked] = useState<Set<string>>(new Set());

	const [homeAssistant, setHomeAssistant] = useState(false);
	const [sendState, setSendState] = useState<
		"idle" | "sending" | "sent" | "error"
	>("idle");
	const [sentCount, setSentCount] = useState(0);
	// Bumped on every reset so a late response cannot touch a newer state.
	const sendRun = useRef(0);

	// Every opening starts with all ingredients ticked and nothing sent.
	useEffect(() => {
		if (!open) return;
		setUnticked(new Set());
		sendRun.current += 1;
		setSendState("idle");
		let cancelled = false;
		setHomeAssistant(false);
		fetchShoppingTargets()
			.then((targets) => {
				if (!cancelled) setHomeAssistant(targets.homeAssistant === true);
			})
			.catch(() => {
				// Without targets the dialog simply offers copying only.
			});
		return () => {
			cancelled = true;
		};
	}, [open]);

	const selected = items.filter((item) => !unticked.has(item.name));

	function toggle(name: string) {
		// A changed selection allows sending again.
		sendRun.current += 1;
		setSendState("idle");
		setUnticked((prev) => {
			const next = new Set(prev);
			if (next.has(name)) next.delete(name);
			else next.add(name);
			return next;
		});
	}

	function handleCopy() {
		const text = formatShoppingList(selected);
		if (copyToClipboard(text)) {
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		}
	}

	async function handleSend() {
		const run = ++sendRun.current;
		setSendState("sending");
		try {
			const count = await sendShoppingList(
				selected.map((item) =>
					item.total
						? { name: item.name, menge: item.total }
						: { name: item.name },
				),
			);
			if (run !== sendRun.current) return;
			setSentCount(count);
			setSendState("sent");
		} catch {
			if (run !== sendRun.current) return;
			setSendState("error");
		}
	}

	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Overlay className="dialog-overlay" />
				<Dialog.Content className="dialog-content" aria-describedby={undefined}>
					<Dialog.Title className="dialog-title">Einkaufsliste</Dialog.Title>
					<ul className="shopping-list">
						{items.map((item) => (
							<li
								key={item.name}
								className={
									unticked.has(item.name)
										? "shopping-list-item shopping-list-item-unticked"
										: "shopping-list-item"
								}
							>
								<label className="shopping-list-item-label">
									<input
										type="checkbox"
										checked={!unticked.has(item.name)}
										onChange={() => toggle(item.name)}
									/>
									<span className="shopping-list-item-name">{item.name}</span>
									{item.total && (
										<span className="shopping-list-item-total">
											{" "}
											{item.total}
										</span>
									)}
								</label>
								{item.entries.map((entry) => (
									<div
										key={`${entry.recipeName}-${entry.amount}-${entry.unit}`}
										className="shopping-list-entry"
									>
										{entry.amount} {entry.unit}
										{entry.preparation && `, ${entry.preparation}`} (
										{entry.recipeName})
									</div>
								))}
							</li>
						))}
					</ul>
					{sendState === "error" && (
						<p role="alert" className="dialog-error">
							Senden fehlgeschlagen. Kopieren funktioniert weiter.
						</p>
					)}
					<div className="dialog-actions">
						<button
							type="button"
							className="dialog-btn dialog-btn-primary"
							onClick={handleCopy}
							disabled={selected.length === 0}
						>
							{copied
								? "Kopiert!"
								: `Kopieren (${selected.length} von ${items.length})`}
						</button>
						{homeAssistant && (
							<button
								type="button"
								className="dialog-btn"
								onClick={handleSend}
								disabled={
									selected.length === 0 ||
									sendState === "sending" ||
									sendState === "sent"
								}
							>
								{sendState === "sending"
									? "Sende …"
									: sendState === "sent"
										? `Gesendet (${sentCount})`
										: "An Home Assistant senden"}
							</button>
						)}
						<Dialog.Close asChild>
							<button type="button" className="dialog-btn">
								Schliessen
							</button>
						</Dialog.Close>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
