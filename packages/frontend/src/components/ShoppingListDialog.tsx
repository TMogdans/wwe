import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import type { AggregatedIngredient } from "../api.js";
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

	// Every opening starts with all ingredients ticked.
	useEffect(() => {
		if (open) setUnticked(new Set());
	}, [open]);

	const selected = items.filter((item) => !unticked.has(item.name));

	function toggle(name: string) {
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
