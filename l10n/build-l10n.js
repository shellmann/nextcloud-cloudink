// Builds l10n/<lang>.js and l10n/<lang>.json (the formats Nextcloud loads)
// from l10n/<lang>-source.json, and fails when a frontend string has no translation.
const fs = require('fs')
const path = require('path')

const PLURAL = { de: 'nplurals=2; plural=(n != 1);' }
const dir = __dirname
const srcDir = path.join(dir, '..', 'src')

function walk(d, ext = /\.(js|vue)$/) {
	return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
		const p = path.join(d, e.name)
		return e.isDirectory() ? walk(p, ext) : (ext.test(e.name) ? [p] : [])
	})
}

const used = new Set()
for (const file of walk(srcDir)) {
	const code = fs.readFileSync(file, 'utf8')
	for (const m of code.matchAll(/\bt\('cloudink', '((?:[^'\\]|\\.)+)'/g)) {
		used.add(m[1].replace(/\\'/g, '\''))
	}
	for (const m of code.matchAll(/\bn\('cloudink', '((?:[^'\\]|\\.)+)', '((?:[^'\\]|\\.)+)'/g)) {
		used.add(`_${m[1]}_::_${m[2]}_`)
	}
}

// Strings of the server side ($l->t('...'))
const libDir = path.join(dir, '..', 'lib')
for (const file of walk(libDir, /\.php$/)) {
	for (const m of fs.readFileSync(file, 'utf8').matchAll(/\$l->t\('((?:[^'\\]|\\.)+)'/g)) {
		used.add(m[1])
	}
}

let failed = false
for (const [lang, plural] of Object.entries(PLURAL)) {
	const translations = JSON.parse(fs.readFileSync(path.join(dir, `${lang}-source.json`), 'utf8'))
	const missing = [...used].filter((k) => !(k in translations))
	if (missing.length > 0) {
		failed = true
		console.error(`${lang}: missing translations:\n  ${missing.join('\n  ')}`)
	}
	// "Deutsch (Förmlich: Sie)" is a language of its own in Nextcloud. Cloudink
	// says "du" there too; without its own file those people would see English
	for (const name of lang === 'de' ? ['de', 'de_DE'] : [lang]) {
		fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ translations, pluralForm: plural }, null, '\t') + '\n')
		fs.writeFileSync(path.join(dir, `${name}.js`), `OC.L10N.register(\n\t"cloudink",\n\t${JSON.stringify(translations, null, '\t').replace(/\n/g, '\n\t')},\n\t"${plural}"\n);\n`)
	}
}
process.exit(failed ? 1 : 0)
