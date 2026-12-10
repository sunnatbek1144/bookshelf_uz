const $ = s => document.querySelector(s)
const esc = s =>
	String(s ?? '').replace(
		/[&<>"]/g,
		c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
	)
const fmt = n => Number(n).toLocaleString('en-US').replace(/,/g, ' ')
const dt = t =>
	t
		? new Date(t).toLocaleString('uz-UZ', {
				dateStyle: 'short',
				timeStyle: 'short',
			})
		: '—'
let token = localStorage.getItem('bs_token') || ''
let tab = 'dash'

function toast(t) {
	const el = $('#toast')
	el.textContent = t
	el.classList.add('show')
	setTimeout(() => el.classList.remove('show'), 2200)
}
async function api(path, body) {
	const r = await fetch('/api/admin/' + path, {
		method: body ? 'POST' : 'GET',
		headers: { 'content-type': 'application/json', 'x-token': token },
		body: body ? JSON.stringify(body) : undefined,
	})
	if (r.status === 401) {
		showLogin()
		throw new Error('auth')
	}
	const j = await r.json()
	if (j.error) throw new Error(j.error)
	return j
}
function showLogin() {
	token = ''
	localStorage.removeItem('bs_token')
	$('#app').classList.add('hidden')
	$('#login').classList.remove('hidden')
}
function showApp() {
	$('#login').classList.add('hidden')
	$('#app').classList.remove('hidden')
	render()
}

$('#loginBtn').onclick = async () => {
	try {
		const r = await fetch('/api/admin/login', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ password: $('#pw').value }),
		})
		const j = await r.json()
		if (!r.ok) throw new Error(j.error)
		token = j.token
		localStorage.setItem('bs_token', token)
		showApp()
	} catch (e) {
		$('#loginErr').textContent = e.message
	}
}
$('#pw').addEventListener(
	'keydown',
	e => e.key === 'Enter' && $('#loginBtn').click(),
)
$('#logout').onclick = showLogin
document.querySelectorAll('nav a').forEach(
	a =>
		(a.onclick = () => {
			document
				.querySelectorAll('nav a')
				.forEach(x => x.classList.remove('active'))
			a.classList.add('active')
			tab = a.dataset.tab
			render()
		}),
)

const userTable = (us, extra) =>
	`<table><tr><th>Ism</th><th>Username</th><th>Do'stlar</th><th>Hafta</th><th>Kirish</th><th>Coin</th>${extra ? '<th></th>' : ''}</tr>${us.map(u => `<tr><td>${esc(u.name)}</td><td>${u.username ? '@' + esc(u.username) : '—'}</td><td>${u.refCount}</td><td>${u.weekRefs}</td><td>${u.visits}</td><td>${u.coins}</td>${extra ? '<td></td>' : ''}</tr>`).join('') || "<tr><td colspan=7>Ma'lumot yo'q</td></tr>"}</table>`

async function render() {
	const m = $('#main')
	m.innerHTML = '<p>Yuklanmoqda…</p>'
	try {
		await views[tab](m)
	} catch (e) {
		if (e.message !== 'auth')
			m.innerHTML = '<p class="err">' + esc(e.message) + '</p>'
	}
}
const views = {
	async dash(m) {
		const s = await api('stats')
		const st = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`
		m.innerHTML = `<h2>📊 Statistika</h2><div class="grid">
      ${st(s.users, 'Jami foydalanuvchi')}${st(s.registered, "Ro'yxatdan o'tgan")}${st(s.today, "Bugun qo'shilgan")}${st(s.activeToday, 'Bugun faol')}
      ${st(s.visits, 'Jami kirishlar')}${st(s.refs, 'Taklif qilinganlar')}${st(s.coins, 'Berilgan coin')}${st(s.banned, 'Banlanganlar')}
      ${st(s.listings.pending, "Kutilayotgan e'lon")}${st(s.listings.active, 'Sotuvda')}${st(s.listings.sold, 'Sotilgan')}${st(s.wanted, 'Kitob kerak')}</div>
      <div class="two"><div class="panel"><h3>🏆 Bu hafta peshqadamlar</h3>${userTable(s.weekTop)}</div>
      <div class="panel"><h3>👑 Eng ko'p odam qo'shganlar</h3>${userTable(s.top)}</div></div>
      <div class="panel"><h3>🔥 Eng faol (kirishlar bo'yicha)</h3>${userTable(s.active)}</div>`
	},
	async users(m) {
		m.innerHTML = `<h2>👥 Foydalanuvchilar</h2><input id="q" placeholder="🔎 Ism, username, telefon yoki ID"><div class="panel" id="ut"></div>`
		const load = async () => {
			const us = await api('users?q=' + encodeURIComponent($('#q').value))
			$('#ut').innerHTML =
				`<table><tr><th>Ism</th><th>Username</th><th>Telefon</th><th>ID</th><th>Do'st</th><th>Kirish</th><th>Coin</th><th>Qo'shilgan</th><th></th></tr>${us
					.map(
						u => `<tr><td>${esc(u.name)} ${u.banned ? '<span class="tag banned">ban</span>' : ''}</td><td>${u.username ? '@' + esc(u.username) : '—'}</td><td>${esc(u.phone)}</td><td>${u.id}</td><td>${u.refCount}</td><td>${u.visits}</td><td>${u.coins}</td><td>${dt(u.joinedAt)}</td>
        <td><button class="btn sm gold" data-coin="${u.id}">🪙</button> <button class="btn sm ${u.banned ? 'ok' : 'bad'}" data-ban="${u.id}" data-b="${u.banned ? 0 : 1}">${u.banned ? 'Ochish' : 'Ban'}</button></td></tr>`,
					)
					.join('')}</table>`
			document.querySelectorAll('[data-ban]').forEach(
				b =>
					(b.onclick = async () => {
						await api(`users/${b.dataset.ban}/ban`, {
							ban: b.dataset.b === '1',
						})
						toast('Bajarildi')
						load()
					}),
			)
			document.querySelectorAll('[data-coin]').forEach(
				b =>
					(b.onclick = async () => {
						const a = prompt('Nechta coin? (manfiy ham mumkin)', '10')
						if (a) {
							await api(`users/${b.dataset.coin}/coins`, { amount: a })
							toast('Coin berildi')
							load()
						}
					}),
			)
		}
		let t
		$('#q').oninput = () => {
			clearTimeout(t)
			t = setTimeout(load, 300)
		}
		load()
	},
	async listings(m) {
		const ls = await api('listings')
		m.innerHTML = `<h2>📚 E'lonlar</h2><div class="panel"><table><tr><th>#</th><th>Kitoblar</th><th>Joy</th><th>Sotuvchi</th><th>Holat</th><th>Sana</th><th></th></tr>${ls
			.map(
				l => `<tr><td>${l.id}</td><td>${l.books.map(b => esc(b.title) + ' — ' + fmt(b.price)).join('<br>')}</td><td>${esc(l.region)}, ${esc(l.city)}</td><td>${esc(l.owner)}</td><td><span class="tag ${l.status}">${l.status}</span></td><td>${dt(l.createdAt)}</td>
      <td>${l.status === 'pending' ? `<a href="/api/admin/photo/${l.check}?t=${token}" target="_blank" class="btn sm ghost">🧾 Chek</a> <button class="btn sm ok" data-a="approve" data-id="${l.id}">✅</button> <button class="btn sm bad" data-a="reject" data-id="${l.id}">❌</button>` : ''}${l.status === 'active' ? `<button class="btn sm ghost" data-a="sold" data-id="${l.id}">Sotildi</button>` : ''}</td></tr>`,
			)
			.join('')}</table></div>`
		m.querySelectorAll('[data-a]').forEach(
			b =>
				(b.onclick = async () => {
					await api(`listings/${b.dataset.id}/${b.dataset.a}`, {})
					toast('Bajarildi')
					render()
				}),
		)
	},
	async contest(m) {
		const s = await api('stats')
		const c = s.contest
		m.innerHTML = `<h2>🏆 «100 ta kitob» konkursi</h2><div class="panel"><h3>${c.week}-hafta sovrini</h3>
      <input id="ct" placeholder="Kitob nomi" value="${esc(c.title)}"><input id="ca" placeholder="Muallif" value="${esc(c.author)}">
      <button class="btn" id="save">💾 Saqlash</button> <button class="btn gold" id="draw">🎲 Hozir g'olibni aniqlash</button>
      <p style="color:var(--mut)">Avtomatik: har juma 15:00 (Toshkent vaqti) da g'olib aniqlanadi. Qatnashish: haftasiga 10+ do'st; do'st soni qancha ko'p — imkoniyat shuncha yuqori.</p></div>
      <div class="panel"><h3>Bu hafta qatnashchilar</h3>${userTable(s.weekTop)}</div>
      <div class="panel"><h3>G'oliblar tarixi</h3>${c.history.map(h => `<p>${h.week}-hafta • «${esc(h.title)}» → <b>${esc(h.name)}</b> (${dt(h.at)})</p>`).join('') || '—'}</div>`
		$('#save').onclick = async () => {
			await api('contest', { title: $('#ct').value, author: $('#ca').value })
			toast('Saqlandi')
		}
		$('#draw').onclick = async () => {
			if (confirm("G'olibni hozir aniqlaymizmi? Hafta yakunlanadi.")) {
				const r = await api('contest/draw', {})
				toast(r.winner ? "G'olib: " + r.winner : "Qatnashchi yo'q")
				render()
			}
		}
	},
	async send(m) {
		m.innerHTML = `<h2>📣 Xabar yuborish</h2><div class="panel"><h3>Hammaga xabar (HTML: &lt;b&gt;, &lt;i&gt; ishlaydi)</h3><textarea id="bt" rows="6" placeholder="Matn…"></textarea><button class="btn" id="go">📤 Yuborish</button></div>
      <div class="panel"><h3>Kanalga tanishtiruv posti</h3><p style="color:var(--mut)">Kanalga bot haqida salom-post joylaydi va qadaydi.</p><button class="btn gold" id="wl">📢 Kanalga joylash</button></div>`
		$('#go').onclick = async () => {
			if (!$('#bt').value.trim() || !confirm('Hammaga yuboramizmi?')) return
			toast('Yuborilmoqda…')
			const r = await api('broadcast', { text: $('#bt').value })
			toast(`✅ ${r.ok} ta, ❌ ${r.fail} ta`)
		}
		$('#wl').onclick = async () => {
			await api('welcome', {})
			toast('Kanalga joylandi')
		}
	},
}
if (token) showApp()
else showLogin()
