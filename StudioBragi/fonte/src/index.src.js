const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
  document.documentElement.innerHTML = '';
  throw new Error('blocked');
}

const cursorGlow = document.getElementById("cursorGlow");
window.addEventListener("mousemove", (e) => {
    cursorGlow.style.left = e.clientX + "px";
    cursorGlow.style.top = e.clientY + "px";
});
const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
        }
    });
}, { threshold: 0.12 });
document.querySelectorAll(".reveal").forEach(el => observer.observe(el));
const canvas = document.getElementById("audioCanvas");
const ctx = canvas.getContext("2d");
let width, height, phase = 0;
function resizeCanvas() {
    width = canvas.width = canvas.parentElement.clientWidth;
    height = canvas.height = canvas.parentElement.offsetHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();
const waves = [
    { amplitude: 48, frequency: 0.008, speed: 0.022, color: "rgba(139, 92, 246, 0.45)", lineWidth: 2.5 },
    { amplitude: 36, frequency: 0.012, speed: 0.032, color: "rgba(56, 189, 248, 0.42)", lineWidth: 2 },
    { amplitude: 62, frequency: 0.005, speed: 0.015, color: "rgba(37, 99, 235, 0.35)", lineWidth: 3 }
];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0;
let visible = false;
function scheduleWaves() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden) frame = requestAnimationFrame(animateWaves);
}
function animateWaves() {
    const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
    if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
      document.documentElement.innerHTML = '';
      throw new Error('blocked');
    }
    ctx.clearRect(0, 0, width, height);
    if (!motion.matches) {
        phase += 1;
    }
    waves.forEach((w, idx) => {
        ctx.beginPath();
        ctx.strokeStyle = w.color;
        ctx.lineWidth = w.lineWidth;
        for (let x = 0; x <= width; x += 6) {
            const envelope = Math.sin((x / width) * Math.PI);
            const y = (height * 0.56) +
                Math.sin(x * w.frequency + phase * w.speed + idx) * w.amplitude * envelope;
            if (x === 0)
                ctx.moveTo(x, y);
            else
                ctx.lineTo(x, y);
        }
        ctx.stroke();
    });
    if (!motion.matches) {
        frame = requestAnimationFrame(animateWaves);
    }
}
new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    scheduleWaves();
}).observe(canvas);
document.addEventListener('visibilitychange', scheduleWaves);
motion.addEventListener('change', scheduleWaves);
window.addEventListener('resize', scheduleWaves);
const menu = document.querySelector('.mobile-menu');
menu.addEventListener('click', e => { if (e.target.closest('a')) menu.open = false; });
document.addEventListener('keydown', e => {
    if (menu.open && e.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
    }
});
document.addEventListener('pointerdown', e => { if (!menu.contains(e.target)) menu.open = false; });
