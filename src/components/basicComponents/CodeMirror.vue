<template>
	<div class="vue-codemirror"></div>
</template>

<script>
import { indentWithTab } from '@codemirror/commands'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { editorTheme } from './editorTheme'

function languageFor(filename) {
	if (/^\.env(?:\.|$)|\.env$/i.test(filename))
		return LanguageDescription.matchLanguageName(languages, 'Shell')
	if (/^makefile$/i.test(filename))
		return LanguageDescription.matchLanguageName(languages, 'CMake')
	return LanguageDescription.matchFilename(languages, filename)
}

function access(readOnly) {
	return [
		EditorState.readOnly.of(readOnly),
		EditorView.editable.of(!readOnly),
	]
}

export default {
	name: 'CodeMirrorEditor',
	props: {
		value: { type: String, default: '' },
		filename: { type: String, default: '' },
		readOnly: Boolean,
		wrap: Boolean,
		tabSize: { type: Number, default: 4 },
		extensions: {
			type: Array,
			default: () => [],
		},
	},
	// Native input events must never be passed to a parent as document text.
	emits: ['input', 'ready', 'save'],
	watch: {
		value(next) {
			// An echoed edit must keep its cursor and history. A new document
			// must never undo back to the previous file or loading placeholder.
			if (next !== this.view.state.doc.toString())
				this.view.setState(this.createState(next))
		},
		readOnly(value) {
			this.view.dispatch({
				effects: this.access.reconfigure(access(value)),
			})
		},
		filename: 'loadLanguage',
	},
	mounted() {
		this.access = new Compartment()
		this.language = new Compartment()
		const parent = this.$el
		this.view = new EditorView({
			parent,
			state: this.createState(this.value),
		})
		this.loadLanguage()
		this.$emit('ready', this.view)
	},
	beforeUnmount() {
		this.view.destroy()
		this.view = null
	},
	methods: {
		createState(doc) {
			const save = () => {
				this.$emit('save')
				return true
			}
			return EditorState.create({
				doc,
				extensions: [
					basicSetup,
					editorTheme,
					EditorState.tabSize.of(this.tabSize),
					this.wrap
						? EditorView.lineWrapping
						: [],
					this.access.of(access(this.readOnly)),
					this.language.of(this.support || []),
					keymap.of([
						indentWithTab,
						{ key: 'Ctrl-s', run: save },
						{ key: 'Meta-s', run: save },
					]),
					EditorView.updateListener.of((update) => {
						if (update.docChanged)
							this.$emit('input', update.state.doc.toString())
					}),
					...this.extensions,
				],
			})
		},
		async loadLanguage() {
			const filename = this.filename
			let support
			try {
				support = await languageFor(filename)?.load()
			} catch {
				// A missing syntax chunk must leave the plain-text editor usable.
			}
			if (!this.view || this.filename !== filename)
				return
			this.support = support
			this.view.dispatch({
				effects: this.language.reconfigure(support || []),
			})
		},
		refresh() {
			this.view?.requestMeasure()
		},
	},
}
</script>
