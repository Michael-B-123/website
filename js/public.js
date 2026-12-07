// --- Public Data (Simulated D1) ---
  const resources = [
    { title: '2026 Main Robot CAD (Onshape)', type: 'CAD' },
    { title: 'Kraken X60 Swerve Wiring Diagram (R2 PDF)', type: 'R2 PDF' },
    { title: 'Team 806 Sponsorship Packet (R2 PDF)', type: 'R2 PDF' }
  ];
  const faqs = [
    { q: 'How do students join The Brooklyn Blacksmiths?', a: 'No prior experience required! Attend our fall kickoff or submit the contact form below.' },
    { q: 'What competitions does FRC 806 attend?', a: 'We compete annually at the New York City Regional, Long Island Regional, and New York Tech Valley Regional.' }
  ];

  function renderPublic() {
    document.getElementById('public-resources').innerHTML = resources.map(r =>
      `<li style="display:flex; justify-content:space-between; background:var(--surface-2); padding:0.55rem 0.8rem; border-radius:8px; border:1px solid var(--border);">
        <span>${r.title}</span><span class="badge badge-ok">${r.type}</span>
      </li>`
    ).join('');
    document.getElementById('public-faqs').innerHTML = faqs.map(f =>
      `<details><summary>${f.q}</summary><p>${f.a}</p></details>`
    ).join('');
  }
  renderPublic();

  function submitContact() {
    document.getElementById('contact-status').textContent = '✓ Verified by Turnstile & saved to D1!';
  }
