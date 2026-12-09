import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags } from '@lezer/highlight'

// Keep the Monokai palette used by the file, Compose and environment editors.
export const editorTheme = [
	EditorView.theme({
		'&': { color: '#f8f8f2', backgroundColor: '#272822' },
		'.cm-scroller': { fontFamily: 'Consolas, "Courier New", monospace' },
		'.cm-content': { caretColor: '#f8f8f2' },
		'.cm-cursor': { borderLeftColor: '#f8f8f2' },
		'.cm-gutters': { backgroundColor: '#272822', color: '#a5a69b', border: 'none' },
		'.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#373831' },
		'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: '#49483e' },
	}, { dark: true }),
	syntaxHighlighting(HighlightStyle.define([
		{
			tag: [tags.keyword, tags.operator, tags.tagName],
			color: '#f92672',
		},
		{
			tag: [tags.string, tags.regexp],
			color: '#e6db74',
		},
		{
			tag: [
				tags.number,
				tags.bool,
				tags.null,
				tags.atom,
			],
			color: '#ae81ff',
		},
		{
			tag: [tags.typeName, tags.className, tags.propertyName],
			color: '#66d9ef',
		},
		{
			tag: [
				tags.function(tags.variableName),
				tags.attributeName,
			],
			color: '#a6e22e',
		},
		{ tag: tags.comment, color: '#999988' },
	])),
]
