// --- 2026 FRC REBUILT Field Map Helper ---
  const rebuiltFieldImg = new Image();
  rebuiltFieldImg.src = '/assets/rebuilt_field.png';
  rebuiltFieldImg.onload = () => clearCanvas();

  function drawRebuiltField(c) {
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    if (rebuiltFieldImg.complete && rebuiltFieldImg.naturalWidth > 0) {
      ctx.drawImage(rebuiltFieldImg, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#0d131d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px sans-serif';
      ctx.fillText('Loading 2026 FRC REBUILT Field...', 14, h / 2);
    }
  }

  function clearCanvas() {
    document.querySelectorAll('#custom-scouting-metrics canvas, #custom-pit-metrics canvas').forEach(c => {
      drawRebuiltField(c);
    });
  }

  // --- Cycle Timer ---
  let timerInt = null, startTime = 0, elapsed = 0;
  function toggleTimer() {
    const btn = document.getElementById('timerBtn');
    if (timerInt) {
      clearInterval(timerInt);
      timerInt = null;
      btn.textContent = 'Start';
    } else {
      startTime = Date.now() - elapsed;
      timerInt = setInterval(() => {
        elapsed = Date.now() - startTime;
        document.getElementById('timerDisplay').textContent = (elapsed / 1000).toFixed(2) + 's';
      }, 50);
      btn.textContent = 'Stop';
    }
  }
  function resetTimer() {
    clearInterval(timerInt); timerInt = null; elapsed = 0;
    document.getElementById('timerDisplay').textContent = '0.00s';
    document.getElementById('timerBtn').textContent = 'Start';
  }

  // --- Pit Inventory (Spreadsheet) ---
  const inventory = [
    { name: 'Kraken X60 Motor', cat: 'Drivetrain', stock: 3 },
    { name: 'CTRE CANcoder', cat: 'Sensors', stock: 2 },
    { name: 'NEO Vortex', cat: 'Intake', stock: 6 },
    { name: 'Polycarbonate 1/4"', cat: 'Frame', stock: 8 }
  ];
  function renderInventory() {
    const invBody = document.getElementById('inventory-tbody'); if (!invBody) return; invBody.innerHTML = inventory.map((item, idx) => `
      <tr>
        <td><input type="text" value="${item.name}" onchange="inventory[${idx}].name=this.value" style="margin:0; padding:0.3rem 0.5rem;" /></td>
        <td style="display:flex; align-items:center; gap:0.35rem;">
          <button class="btn btn-secondary btn-sm" onclick="changeStock(${idx}, -1)">-</button>
          <input type="number" value="${item.stock}" min="0" onchange="inventory[${idx}].stock=Math.max(0, parseInt(this.value)||0); renderInventory();" style="width:60px; margin:0; padding:0.3rem; text-align:center;" />
          <button class="btn btn-secondary btn-sm" onclick="changeStock(${idx}, 1)">+</button>
        </td>
        <td>${item.stock <= 2 ? '<span class="badge badge-low">Low Stock</span>' : '<span class="badge badge-ok">In Stock</span>'}</td>
        <td><button class="btn btn-secondary btn-sm" onclick="inventory.splice(${idx}, 1); renderInventory();">✕</button></td>
      </tr>
    `).join('');
  }
  function changeStock(idx, delta) {
    inventory[idx].stock = Math.max(0, inventory[idx].stock + delta);
    renderInventory();
  }
  function addInventoryRow() {
    inventory.push({ name: 'New Part', cat: 'General', stock: 1 });
    renderInventory();
  }
  renderInventory();

  function simulateQR() {
    if (inventory[0].stock > 0) inventory[0].stock--;
    renderInventory();
  }
