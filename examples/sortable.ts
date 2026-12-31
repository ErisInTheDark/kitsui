import { Component, Sortable, State, Style, type DraggableExtensions } from "@inthedark/kitsui";

interface Item {
	readonly id: string;
	readonly label: string;
}

const ItemTransfer = Sortable.Transfer<Item>("items")

const listStyle = Style.Class("sortable-list", {
	border: "2px solid #8884",
	display: "flex",
	flexDirection: "column",
	gap: "8px",
	margin: "8px 0",
	padding: "16px",
})

const rowStyle = Style.Class("sortable-row", {
	cursor: "grab",
	padding: "8px 12px",
})

const placeholderStyle = Style.Class("sortable-placeholder", {
	border: "1px dashed #0284c7",
	display: "block",
	minHeight: "36px",
})

const exampleStyle = Style.Class("sortable-example", {
	display: "grid",
	gap: "12px",
})

function renderItem (item: State.Readonly<Item>): Component {
	return Component("button")
		.class.add(rowStyle)
		.text.set(item.$map(value => value.label))
}

function placeholder (_component: Component & DraggableExtensions): Component {
	return Component()
		.class.add(placeholderStyle)
}

export default function SortableExample (): Component {
	const sortableOptions = {
		placeholder,
		render: renderItem,
		transfer: ItemTransfer,
	}
	const items = Component()
		.class.add(listStyle)
		.and(Sortable, [
			{ id: "alpha", label: "Alpha" },
			{ id: "beta", label: "Beta" },
			{ id: "gamma", label: "Gamma" },
		], sortableOptions)
	const selected = Component()
		.class.add(listStyle)
		.and(Sortable, [{ id: "delta", label: "Delta" }], sortableOptions)

	// Each sortable owns a list; dropping a card moves its entry, or hands it to the other list.
	const count = Component("p")
		.text.set(selected.sortable.items.$length.$map(length => `${length} selected`))

	return Component()
		.class.add(exampleStyle)
		.append(items, selected, count)
}
