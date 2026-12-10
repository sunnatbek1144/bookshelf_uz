const tg = window.Telegram?.WebApp
tg?.ready()
tg?.expand()
const $ = s => document.querySelector(s)
const esc = s =>
	String(s ?? '').replace(
		/[&<>"]/g,
		c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
	)
const fmt = n => Number(n).toLocaleString('en-US').replace(/,/g, ' ')
const CATS = [
	['all', '🌐 Hammasi'],
	['fan', '🔬 Fan'],
	['til', '🗣 Til'],
	['badiiy', '📖 Badiiy'],
	['diniy', '🕌 Diniy'],
	['bolalar', '🧸 Bolalar'],
	['biznes', '💼 Biznes'],
	['darslik', '🎓 Darslik'],
	['boshqa', '📦 Boshqa'],
]
let cat = 'all',
	tab = 'market',
	me = null

async function getMe() {
	try {
		const r = await fetch('/api/app/me', {
			headers: { 'x-init-data': tg?.initData || '' },
		})
		const j = await r.json()
		if (!j.error) {
			me = j
			$('#coins').textContent = '🪙 ' + me.coins
		}
	} catch (_) {}
}
function renderCats() {
	$('#cats').innerHTML = CATS.map(
		([k, t]) =>
			`<button class="chip ${k === cat ? 'on' : ''}" data-k="${k}">${t}</button>`,
	).join('')
	document.querySelectorAll('.chip').forEach(
		b =>
			(b.onclick = () => {
				cat = b.dataset.k
				renderCats()
				market()
			}),
	)
}
async function market() {
	const v = $('#view')
	v.innerHTML = '<div class="empty">⏳ Yuklanmoqda…</div>'
	const r = await fetch(
		`/api/app/listings?cat=${cat}&q=${encodeURIComponent($('#q').value)}`,
	)
	const ls = await r.json()
	if (!ls.length) {
		v.innerHTML = '<div class="empty">😕 Hech narsa topilmadi</div>'
		return
	}
	v.innerHTML = ls
		.map((l, i) => {
			const b = l.books[0]
			return `<div class="item ${l.status === 'sold' ? 'sold-item' : ''}" data-i="${i}" style="animation-delay:${i * 30}ms">
    <img loading="lazy" src="/api/photo/${b.photo}" alt=""><div><span class="badge ${l.status === 'active' ? 'ok' : 'sold'}">${l.status === 'active' ? '✅ Bor' : '❌ Sotildi'}</span>
    <h4>${esc(b.title)}${l.books.length > 1 ? ` <small>+${l.books.length - 1}</small>` : ''}</h4><div class="meta">${esc(b.cond)}<br>📍 ${esc(l.city)}</div><div class="price">${fmt(b.price)} so'm</div></div></div>`
		})
		.join('')
	document
		.querySelectorAll('.item')
		.forEach(el => (el.onclick = () => open(ls[el.dataset.i])))
}
function open(l) {
	const sheet = $('#sheet')
	sheet.innerHTML = `<div class="gal">${l.books.map(b => `<img src="/api/photo/${b.photo}" alt="">`).join('')}</div>
    <span class="badge ${l.status === 'active' ? 'ok' : 'sold'}">${l.status === 'active' ? '✅ Bor' : '❌ Sotildi'}</span> <b>#${l.id}</b>
    ${l.books.map(b => `<p><b>${esc(b.title)}</b><br><span class="meta">${esc(b.cond)} • ⚠️ ${esc(b.defect)}<br>#${b.cat}</span><br><b class="price">${fmt(b.price)} so'm</b></p>`).join('')}
    <p class="meta">📍 ${esc(l.region)}, ${esc(l.city)}</p>
    ${l.status === 'active' ? `<a class="btn gold" href="https://t.me/${l.owner.replace('@', '')}">📩 Sotuvchiga yozish ${esc(l.owner)}</a>` : '<div class="btn" style="background:#888">❌ Sotilgan</div>'}
    <button class="btn" id="close" style="background:var(--card);color:var(--text);border:1px solid var(--line)">Yopish</button>`
	$('#modal').classList.remove('hidden')
	$('#close').onclick = () => $('#modal').classList.add('hidden')
	$('#modal').onclick = e => {
		if (e.target.id === 'modal') $('#modal').classList.add('hidden')
	}
	tg?.HapticFeedback?.impactOccurred('light')
}
function contest() {
	const v = $('#view')
	const n = me?.weekRefs || 0,
		min = me?.min || 10
	v.innerHTML = `<div class="box"><h3>🏆 100 ta kitob ${me ? '• ' + me.contest.week + '-hafta' : ''}</h3>
    <p>🎁 Sovrin: <b>${me?.contest.title ? '«' + esc(me.contest.title) + '» — ' + esc(me.contest.author) : "tez orada e'lon qilinadi"}</b></p>
    <p class="meta">⏰ Har juma soat 15:00 da kitob o'z egasini topadi!</p>
    <div class="bar"><i style="width:${Math.min(100, (n / min) * 100)}%"></i></div>
    <b>${n}/${min}</b> ${n >= min ? "✅ Siz qatnashyapsiz! Ko'proq odam qo'shing — imkoniyat oshadi." : `— yana ${min - n} ta odam kerak`}
    ${me ? `<a class="btn gold" href="https://t.me/share/url?url=${encodeURIComponent(me.link)}&text=${encodeURIComponent('📚 Bookshelf UZ — kitoblar yangi egasini topadi!')}">📤 Do'stlarga yuborish</a>` : '<p class="meta">Ma\'lumot uchun botdan oching.</p>'}</div>`
}
function profile() {
	const v = $('#view')
	v.innerHTML = me
		? `<div class="box"><h3>👤 ${esc(me.name)}</h3><p>🪙 Coin: <b>${me.coins}</b><br>👥 Taklif qilganlar: <b>${me.refCount}</b><br>📆 Bu hafta: <b>${me.weekRefs}</b></p>
    <p class="meta">Havolangiz:<br>${esc(me.link)}</p><button class="btn" id="cp">📋 Nusxalash</button></div>`
		: '<div class="empty">Profil uchun Mini Appni bot ichidan oching.</div>'
	$('#cp') &&
		($('#cp').onclick = () => {
			navigator.clipboard?.writeText(me.link)
			tg?.HapticFeedback?.notificationOccurred('success')
			$('#cp').textContent = '✅ Nusxalandi'
		})
}
function show() {
	const home = tab === 'market'
	$('#q').style.display = home ? '' : 'none'
	$('#cats').style.display = home ? '' : 'none'
	if (home) market()
	else if (tab === 'contest') contest()
	else profile()
}
document.querySelectorAll('.tabbar button').forEach(
	b =>
		(b.onclick = () => {
			document
				.querySelectorAll('.tabbar button')
				.forEach(x => x.classList.remove('on'))
			b.classList.add('on')
			tab = b.dataset.t
			show()
		}),
)
let t
$('#q').oninput = () => {
	clearTimeout(t)
	t = setTimeout(market, 350)
}
renderCats()
getMe().then(show)
