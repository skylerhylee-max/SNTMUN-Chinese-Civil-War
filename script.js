const map = L.map('map').setView([30, 120], 4);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: 'Map data © OpenStreetMap contributors'
}).addTo(map);
// Move faction info panel closer to faction list panel
document.addEventListener('DOMContentLoaded', function() {
  // Ensure the panels are side by side and info is right next to list
  const panels = document.getElementById('faction-panels');
  if (panels) {
    panels.style.display = 'flex';
    panels.style.flexDirection = 'row';
    panels.style.alignItems = 'flex-start';
    panels.style.gap = '0px';
    // Make sure list and details are close
    const list = document.getElementById('faction-list');
    const details = document.getElementById('faction-details');
    if (list) list.style.marginRight = '8px';
    if (details) details.style.marginLeft = '0px';
  }
});
let moveCircle = null;
let moveOrigin = null;

// Helper: Convert km to degrees latitude/longitude (approximate, works for small distances)
function kmToDegreesLat(km) {
  return km / 111.32;
}
function kmToDegreesLng(km, lat) {
  return km / (111.32 * Math.cos(lat * Math.PI / 180));
}

// Patch unit marker dragstart to show move circle
function enableMoveCircleForUnits() {
  units.forEach(unit => {
    if (!unit.marker._moveCircleEnabled) {
      unit.marker.on('dragstart', function(e) {
        // Remove previous circle if any
        if (moveCircle) {
          map.removeLayer(moveCircle);
          moveCircle = null;
        }
        moveOrigin = unit.marker.getLatLng();
        // 400km radius in degrees (approx)
        const radiusMeters = 400000;
        moveCircle = L.circle(moveOrigin, {
          radius: radiusMeters,
          color: '#ef0808ff',
          fillOpacity: 0.08,
          weight: 2,
          dashArray: '6 6',
          interactive: false
        }).addTo(map);
      });
      unit.marker.on('dragend', function(e) {
        if (moveCircle) {
          map.removeLayer(moveCircle);
          moveCircle = null;
        }
        moveOrigin = null;
      });
      unit.marker._moveCircleEnabled = true;
    }
  });
}

// Enable move circle after adding or enabling dragging
const origEnableUnitDragging = enableUnitDragging;
enableUnitDragging = function() {
  origEnableUnitDragging();
  enableMoveCircleForUnits();
};
map.setView([32, 110], 4); // Move center further up and to the left of Qinghai so the Philippines is not covered

// Increase Warchest display to 15 size font (entire line)
document.addEventListener('DOMContentLoaded', function() {
  const style = document.createElement('style');
  style.textContent = `
    #faction-details .warchest-row {
      font-size: 15px !important;
    }
    #shortcut-hints {
      position: fixed;
      left: 16px;
      bottom: 90px; /* moved higher from 60px */
      background: rgba(255,255,255,0.95);
      color: #222;
      font-size: 13px;
      border-radius: 6px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      padding: 8px 16px;
      z-index: 1001;
      line-height: 1.7;
      pointer-events: none;
      user-select: none;
    }
    #shortcut-hints b {
      color: #0033cc;
      font-weight: bold;
    }
  `;
  document.head.appendChild(style);

  // Add shortcut hints to bottom left
  if (!document.getElementById('shortcut-hints')) {
    const div = document.createElement('div');
    div.id = 'shortcut-hints';
    div.innerHTML = `
      <b>Shortcuts:</b>
      <br><b>A</b>: Add Unit for selected faction
      <br><b>S</b>: Remove Unit for selected faction
      <br><b>D</b>: Remove Claimed Province for selected faction
      <br><b>Click province</b>: Claim province for selected faction
      <br><b>Drag unit</b>: Move unit
    `;
    document.body.appendChild(div);
    }
  });

  // Patch updateFactionInfo to wrap Warchest row in .warchest-row
  const origUpdateFactionInfo_Warchest = updateFactionInfo;
  updateFactionInfo = function() {
    origUpdateFactionInfo_Warchest();
    const info = document.getElementById('faction-details');
    if (currentFaction) {
    // Find the editable money input and wrap its parent in .warchest-row
    // (Assumes the editable money input is present)
    const inputs = info.querySelectorAll('input[type="number"]');
    for (const input of inputs) {
      if (
      input.parentElement &&
      /Warchest/i.test(input.parentElement.innerHTML)
      ) {
      input.parentElement.classList.add('warchest-row');
      }
    }
    }
  };
document.addEventListener('DOMContentLoaded', function() {
  const panels = document.getElementById('faction-panels');
  if (panels) {
    panels.style.flexDirection = 'row';
    panels.style.alignItems = 'flex-start';
    panels.style.gap = '0px';
    // Optionally, adjust widths for better side-by-side appearance
    const list = document.getElementById('faction-list');
    const details = document.getElementById('faction-details');
    if (list) list.style.minWidth = '180px';
    if (details) details.style.minWidth = '220px';
  }
});
let factions = {};
let currentFaction = null;
let placingUnit = false;
let units = [];
let turn = 1;

const incomeLevels = {
  0: 1.9,
  1: 1.5,
  2: 1,
  3: 0.75,
  4: 0.5,
  5: 0.4,
  6: 0.3,
  7: 0.2,
  8: 0.1,
  9: 0.05,
};
// When a province is claimed, remove it from the previous owner's provinces and subtract its income
// (removed duplicate/old transferProvinceControl function to avoid errors)
// --- REMOVE CLAIMED PROVINCE BUTTON ---
function createRemoveProvinceButton() {
  const btn = document.createElement('button');
  btn.textContent = 'Remove Claimed Province';
  btn.style.margin = '8px 0 8px 0';
  btn.onclick = function() {
    if (!currentFaction) return;
    // Highlight provinces controlled by current faction
    if (provinceLayer) {
      provinceLayer.eachLayer(layer => {
        const region = layer.feature && layer.feature.properties.REGION;
        if (region && factions[currentFaction].provinces.includes(region)) {
          layer.setStyle({ weight: 3, color: 'red' });
          layer.off('click', layer._removeProvinceHandler);
          layer._removeProvinceHandler = function handler() {
            // Remove province from faction
            const idx = factions[currentFaction].provinces.indexOf(region);
            if (idx !== -1) {
              factions[currentFaction].provinces.splice(idx, 1);
              const incomeLevel = provinceIncomeCategories[region] ?? 4;
              factions[currentFaction].income = Math.round((factions[currentFaction].income - incomeLevels[incomeLevel]) * 100) / 100;
              // Remove control from geojson property
              layer.feature.properties.controlledBy = undefined;
              layer.feature.properties.faction = undefined;
              layer.setStyle({ fillColor: '#ccc', weight: 1, color: '#666' });
              updateFactionInfo();
            }
            // Remove highlight from all provinces
            provinceLayer.eachLayer(l => {
              l.setStyle({ weight: 1, color: '#666', fillColor: l.feature && l.feature.properties.controlledBy && factions[l.feature.properties.controlledBy] ? factions[l.feature.properties.controlledBy].color : '#ccc' });
              l.off('click', l._removeProvinceHandler);
            });
          };
          layer.on('click', layer._removeProvinceHandler);
        }
      });
    }
  };
  return btn;
}

// Patch updateFactionInfo to add the remove province button and restructure info list
const origUpdateFactionInfo3 = updateFactionInfo;
updateFactionInfo = function() {
  origUpdateFactionInfo3();
  const info = document.getElementById('faction-details');
  if (currentFaction) {
    // Clear info and rebuild with new structure
    info.innerHTML = '';
    const faction = factions[currentFaction];
    // Title
    const title = document.createElement('h3');
    title.style.color = faction.color;
    title.textContent = currentFaction;
    info.appendChild(title);

    // Provinces controlled
    const provDiv = document.createElement('div');
    provDiv.innerHTML = `<b>Provinces Controlled:</b> ${faction.provinces.length}`;
    info.appendChild(provDiv);

    // Units controlled
    const unitDiv = document.createElement('div');
    unitDiv.innerHTML = `<b>Units Controlled:</b> ${units.filter(u => u.faction === currentFaction).length}`;
    info.appendChild(unitDiv);

    // Province list
    const provList = document.createElement('ul');
    provList.innerHTML = faction.provinces.map(p => `<li>${p}</li>`).join('');
    info.appendChild(provList);

    // Add remove province button
    const btn = createRemoveProvinceButton();
    info.appendChild(btn);
  }
  // --- Highlight factions at risk of bankruptcy in faction list ---
  const list = document.getElementById('faction-list');
  if (list) {
    Array.from(list.children).forEach(btn => {
      const name = btn.textContent.replace(/^\s*$/, '').replace(/^\s*\u{1F4B7}?\s*/u, ''); // Remove any previous icon
      const faction = factions[name];
      if (!faction) return;
      // Calculate upkeep (manual override or default)
      let unitCount = units.filter(u => u.faction === name).length;
      let upkeep = typeof faction.manualUpkeep === 'number'
        ? faction.manualUpkeep
        : Math.round(unitCount * 0.3 * 100) / 100;
      let nextMoney = faction.money + faction.income - upkeep;
      // Remove any previous bankrupt image
      if (btn.querySelector('.bankrupt-icon')) {
        btn.querySelector('.bankrupt-icon').remove();
      }
      // Only show bankrupt.jpg if faction's total money is below 0
      if (faction.money < 0) {
        btn.style.color = 'yellow';
        btn.style.textShadow = '0 0 2px #222, 0 0 4px #222';
        // Add bankrupt.jpg icon to the left
        const img = document.createElement('img');
        img.src = 'bankrupt.jpg';
        img.alt = 'Bankrupt';
        img.className = 'bankrupt-icon';
        img.style.width = '20px';
        img.style.height = '20px';
        img.style.verticalAlign = 'middle';
        img.style.marginRight = '6px';
        btn.insertBefore(img, btn.firstChild);
      } else if (nextMoney < 0) {
        btn.style.color = 'yellow';
        btn.style.textShadow = '0 0 2px #222, 0 0 4px #222';
      } else {
        btn.style.color = '';
        btn.style.textShadow = '';
      }
    });
  }
};

// Patch provinceLayer click handler to transfer control
const origOnEachFeature = function(feature, layer) {
  layer.on('click', () => {
    if (!currentFaction || placingUnit) return;
    const region = feature.properties.REGION || 'Unknown';
    const incomeLevel = feature.properties.income || 4;
    // Remove from previous owner if any
    transferProvinceControl(region, currentFaction);
    layer.setStyle({ fillColor: factions[currentFaction].color });
    feature.properties.controlledBy = currentFaction;
    if (!factions[currentFaction].provinces.includes(region)) {
      factions[currentFaction].provinces.push(region);
      factions[currentFaction].income = Math.round((factions[currentFaction].income + incomeLevels[incomeLevel]) * 100) / 100;
    }
    updateFactionInfo();
  });
};
function addUnitForCurrentFaction() {
  if (!currentFaction) return;
  if (factions[currentFaction].money < 1) return; // Prevent if not enough money
  placingUnit = true;
  map.once('click', function(e) {
    const marker = L.marker(e.latlng, {
      title: currentFaction,
      icon: L.divIcon({
        className: 'unit-marker',
        html: `<div style="background:${factions[currentFaction].color};width:6px;height:6px;border-radius:3px;border:2px solid #222"></div>`
      }),
      draggable: true // Allow marker to be dragged
    }).addTo(map);

    marker.on('dragend', function(ev) {
      // Update unit position after drag
      const unit = units.find(u => u.marker === marker);
      if (unit) {
        unit.latlng = [marker.getLatLng().lat, marker.getLatLng().lng];
      }
    });

    units.push({
      faction: currentFaction,
      latlng: e.latlng,
      marker: marker
    });
    factions[currentFaction].money = Math.round((factions[currentFaction].money - 1) * 100) / 100;
    placingUnit = false;
    updateFactionInfo();
    enableUnitDragging();
  });
}

// Keyboard shortcut: press "a" to add unit for current faction
document.addEventListener('keydown', function(e) {
  if (e.key === 'a' && !placingUnit && currentFaction) {
    addUnitForCurrentFaction();
  }
});
// Keyboard shortcut: press "s" to remove unit for current faction
document.addEventListener('keydown', function(e) {
  if (e.key === 's' && !placingUnit && currentFaction) {
    // Trigger Remove Unit button logic
    const removeBtn = document.querySelector('#faction-details button:nth-of-type(2)');
    if (removeBtn && removeBtn.textContent.includes('Remove Unit')) {
      removeBtn.click();
    }
  }
});
// Keyboard shortcut: press "d" to remove claimed province for current faction
document.addEventListener('keydown', function(e) {
  if (e.key === 'd' && !placingUnit && currentFaction) {
    // Trigger Remove Claimed Province button logic
    const removeProvBtn = Array.from(document.querySelectorAll('#faction-details button')).find(btn => btn.textContent.includes('Remove Claimed Province'));
    if (removeProvBtn) removeProvBtn.click();
  }
});

// Add this at the end of your script to create the "Next Turn" button at the bottom left:
if (!document.getElementById('next-turn-btn')) {
  const nextTurnBtn = document.createElement('button');
  nextTurnBtn.id = 'next-turn-btn';
  nextTurnBtn.textContent = 'Next Turn';
  nextTurnBtn.style.position = 'fixed';
  nextTurnBtn.style.left = '16px';
  nextTurnBtn.style.bottom = '16px';
  nextTurnBtn.style.zIndex = 1000;
  nextTurnBtn.style.padding = '12px 24px';
  nextTurnBtn.style.fontSize = '16px';
  nextTurnBtn.style.background = '#222';
  nextTurnBtn.style.color = '#fff';
  nextTurnBtn.style.border = 'none';
  nextTurnBtn.style.borderRadius = '6px';
  nextTurnBtn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.2)';
  nextTurnBtn.onclick = () => nextTurn();
  document.body.appendChild(nextTurnBtn);

  // Show turn number beside the button
  if (!document.getElementById('turn-number')) {
    const turnNum = document.createElement('span');
    turnNum.id = 'turn-number';
    turnNum.textContent = `Turn: ${turn}`;
    turnNum.style.marginLeft = '16px';
    turnNum.style.fontWeight = 'bold';
    turnNum.style.fontSize = '18px';
    turnNum.style.color = '#222';
    turnNum.style.background = '#fff';
    turnNum.style.padding = '4px 12px';
    turnNum.style.borderRadius = '4px';
    turnNum.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)';
    // Place beside the button
    nextTurnBtn.parentNode.insertBefore(turnNum, nextTurnBtn.nextSibling);
  }
}

// Patch updateFactionInfo to show and allow editing of upkeep, income, and money
const origUpdateFactionInfo2 = updateFactionInfo;
updateFactionInfo = function() {
  origUpdateFactionInfo2();
  const info = document.getElementById('faction-details');
  if (currentFaction) {
    // Remove any existing upkeep display to ensure only one
    const oldUpkeep = info.querySelector('.unit-upkeep-display');
    if (oldUpkeep) oldUpkeep.remove();

    const unitCount = units.filter(u => u.faction === currentFaction).length;
    let upkeep = (unitCount * 0.3);
    upkeep = Math.round(upkeep * 100) / 100;

    // Editable fields
    const faction = factions[currentFaction];

    // Editable Money
    let moneyDiv = document.createElement('div');
    moneyDiv.innerHTML = `<b>Warchest</b> <input type="number" step="0.01" min="0" style="width:60px" value="${faction.money.toFixed(2)}"> million 銀元`;
    moneyDiv.querySelector('input').onchange = function() {
      faction.money = Math.round(parseFloat(this.value) * 100) / 100;
      updateFactionInfo();
    };

    // Editable Income
    let incomeDiv = document.createElement('div');
    incomeDiv.innerHTML = `<b>Income:</b> <input type="number" step="0.01" min="0" style="width:60px" value="${faction.income.toFixed(2)}"> million 銀元/turn`;
    incomeDiv.querySelector('input').onchange = function() {
      faction.income = Math.round(parseFloat(this.value) * 100) / 100;
      updateFactionInfo();
    };

    // Editable Upkeep (manual override)
    let upkeepDiv = document.createElement('div');
    upkeepDiv.className = 'unit-upkeep-display';
    upkeepDiv.innerHTML = `<b>Upkeep:</b> <input type="number" step="0.01" min="0" style="width:60px" value="${upkeep.toFixed(2)}"> million 銀元/turn`;
    upkeepDiv.querySelector('input').onchange = function() {
      // This sets a manual override for upkeep for this faction
      faction.manualUpkeep = Math.round(parseFloat(this.value) * 100) / 100;
      updateFactionInfo();
    };

    // Insert editable fields
    // Remove old income/money/upkeep fields
    Array.from(info.children).forEach(child => {
      if (
        child.innerHTML && (
          child.innerHTML.includes('Total Money:') ||
          child.innerHTML.includes('Income:') ||
          child.className === 'unit-upkeep-display'
        )
      ) {
        child.remove();
      }
    });

    // Insert in order
    info.insertBefore(moneyDiv, info.children[1] || null);
    info.insertBefore(incomeDiv, info.children[2] || null);
    info.insertBefore(upkeepDiv, info.children[3] || null);
  }
};

// Subtract upkeep and add income for each faction on next turn
const origNextTurn = nextTurn;
nextTurn = function() {
  turn++;
  for (const name in factions) {
    const unitCount = units.filter(u => u.faction === name).length;
    let income = factions[name].income;
    // Use manual override if set, else calculate
    let upkeep = typeof factions[name].manualUpkeep === 'number'
      ? factions[name].manualUpkeep
      : Math.round(unitCount * 0.3 * 100) / 100;
    // Round to nearest hundredth
    income = Math.round(income * 100) / 100;
    upkeep = Math.round(upkeep * 100) / 100;
    factions[name].money += income;
    factions[name].money -= upkeep;
    // Round money to nearest hundredth
    factions[name].money = Math.round(factions[name].money * 100) / 100;
  }
  const turnNum = document.getElementById('turn-number');
  if (turnNum) turnNum.textContent = `Turn: ${turn}`;
  updateFactionInfo();
};

function createAddUnitButton() {
  const btn = document.createElement('button');
  btn.textContent = 'Add Unit';
  btn.onclick = addUnitForCurrentFaction;
  btn.style.margin = '8px 4px 8px 0';
  return btn;
}

// --- REMOVE UNIT BUTTON ---
function createRemoveUnitButton() {
  const btn = document.createElement('button');
  btn.textContent = 'Remove Unit';
  btn.style.margin = '8px 0 8px 0';
  btn.onclick = function() {
    // Highlight units of current faction for removal
    units.forEach(u => {
      if (u.faction === currentFaction) {
        u.marker.getElement().style.outline = '2px solid red';
        u.marker.getElement().style.cursor = 'pointer';
        u.marker.off('click'); // Remove previous click
        u.marker.on('click', function handler() {
          // Remove marker from map and units array
          map.removeLayer(u.marker);
          units = units.filter(x => x !== u);
          updateFactionInfo();
          // Remove highlight from all units
          units.forEach(u2 => {
            if (u2.marker.getElement()) {
              u2.marker.getElement().style.outline = '';
              u2.marker.getElement().style.cursor = '';
            }
            u2.marker.off('click');
          });
        });
      }
    });
  };
  return btn;
}

// Patch updateFactionInfo to add the buttons
const origUpdateFactionInfo = updateFactionInfo;
updateFactionInfo = function() {
  origUpdateFactionInfo();
  const info = document.getElementById('faction-details');
  if (currentFaction) {
    const btnGroup = document.createElement('div');
    btnGroup.style.display = 'flex';
    btnGroup.style.gap = '8px';
    btnGroup.appendChild(createAddUnitButton());
    btnGroup.appendChild(createRemoveUnitButton());
    info.appendChild(btnGroup);
  }
};

const provinceIncomeCategories = {
  "Shanghai": 0,
  "Nanjing": 0,
  "Kanto": 1,
  "Kansai": 1,
  "Zhejiang": 1,
  "Taiwan": 1,
  "Hong Kong": 1,
  "Tianjin": 1,
  "Wuhan": 1,
  "British Malaya": 1,
  "Luoyang": 1,
  "Henan": 1,
  "Qingdao": 2,
  "Guangzhou": 2,
  "Mukden": 2,
  "Beijing": 2,
  "Central Thailand": 2,
  "Nanchang": 2,
  "Burma": 3,
  "Philippines": 3,
  "Chubu": 3,
  "Kyushu": 3,
  "Jiangsu": 3,
  "Jinan": 3,
  "Chongqing": 4,
  "Central Vietnam": 4,
  "Anhui": 4,
  "Shandong": 4,
  "Primorsky": 4,
  "Harbin": 4,
  "North Korea": 4,
  "South Korea": 4,
  "Sichuan": 5,
  "Guangxi": 5,
  "Jiangxi": 5,
  "North Vietnam": 5,
  "Tohoku": 5,
  "Chugoku": 5,
  "South Vietnam": 5,
  "Xinjiang": 5,
  "South Thailand": 5,
  "Fengtian": 5,
  "Xiamen": 6,
  "Guangdong": 6,
  "Khabarovsk": 6,
  "Zabaykalsky": 6,
  "Chahar": 6,
  "Shaanxi": 6,
  "Chuanbian": 6,
  "Keijo": 6,
  "Shanxi": 7,
  "Hubei": 7,
  "Guizhou": 7,
  "Hokkaido": 7,
  "Shikoku": 7,
  "Rehe": 7,
  "Zhili": 7,
  "Hunan": 7,
  "Briitish Borneo": 7,
  "North Thailand": 7,
  "Amur": 7,
  "Hawaii": 7,
  "Laos": 8,
  "Ningxia": 8,
  "Suiyuan": 8,
  "Gansu": 8,
  "Yunnan": 8,
  "Qinghai": 8,
  "Tibet": 8,
  "Sakhalin": 8,
  "Northeast Thailand": 8,
  "Jilin": 8,
  "Fujian": 8,
  "Cambodia": 9,
  "Mongolia": 9,
  "Heilongjiang": 9,
  "Hainan": 9
};

// --- STARTING UNITS CHARACTERISTIC FOR EACH FACTION ---
const startingUnitsMap = {
  "Nanjing Nationalists": 12,
  "Wuhan Nationalists": 7,
  "Fengtian Faction": 20,
  "Sun Chuanfang": 5,
  "Yang Sen": 2,
  "Li Zhongren": 3,
  "Feng Yuhsiang": 4,
  "Yen Xishan": 4,
  "Japanese": 10,
  "Communists": 1,
  "French": 1,
  "American": 2,
  "British": 1,
  "Soviet": 6,
  "German": 1,
  "Ma Clique": 2,
  "Siam": 1,
  "Wu Peifu": 4
};

// --- STARTING UNIT COORDINATES SYSTEM ---
// For each faction, you can specify an array of coordinates for starting units.
// If a coordinate is not provided for a unit, it will fall back to province random or map center.
const startingUnitCoordinates = {
  "Nanjing Nationalists": [
  [32.05, 118.78], // Nanjing – capital, command center
  [30.533412186794653, 117.05990778634492], // Shanghai – economic hub, KMT-aligned
  [30.25, 120.17], // Hangzhou – Zhejiang core city
  [29.87, 121.55], // Ningbo – southeastern coast
  [27.10853324577013, 114.9839430409387], // Fuzhou – major Fujian port
  [24.48, 118.08], // Quanzhou – southern Fujian garrison
  [31.82701782394535, 117.21044008553457], // Hefei – Anhui capital
  [33.643171850915586, 116.94318999603158], // Wuxi – Jiangsu interior
  [31.78, 119.97], // Changzhou – Jiangsu railway corridor
  [31.300579456580394, 120.56518918626494], // Kunming – base in Yunnan
  [28.269903569567163, 117.07313598250718], // Zhaotong – NE Yunnan, Sichuan front
  [28.039609397730494, 120.67722181262468]  // **Shantou** – key eastern Guangdong port
],
  "Wuhan Nationalists": [
  [32.02345879260507, 112.12754120561291], // Xiangyang
  [29.65981667153058, 115.95048325548336], // Jiujiang
  [28.226245076535402, 112.93704779316252], // Yueyang
  [26.644148612841427, 106.5987125504275], // Huaihua
  [30.64, 111.42], // Yichang
  [28.68, 115.88], // Nanchang
  [30.61106386180397, 114.29982740064494]  // Yichun
],
  "Fengtian Faction": [
  [36.663711, 117.059543], // Jinan
  [40.870954083598754, 122.69884069837344], // Anshan – industrial hub
  [40.12357149589755, 124.37483118477363], // Yingkou – port access
  [41.2906, 123.7418], // Benxi – ironworks
  [41.1192, 121.1336], // Jinzhou – forward base near Great Wall
  [43.1595, 124.3524], // Siping – major garrison in south Jilin
  [41.73, 125.94], // Tonghua – mountain stronghold
  [43.8371, 126.5491], // Jilin City – provincial capital
  [43.8838, 125.3239], // Changchun – railway base
  [42.2966, 123.8347], // Tieling – support line
  [35.105010870289824, 118.35281536676153], // Liaoyuan – south Jilin
  [45.7427, 126.6625], // Harbin – administrative HQ
  [44.5857, 129.6081], // Mudanjiang – east flank
  [36.089230, 120.367423], // Qingdao
  [39.6309, 118.1803], // Tangshan – coal mines, rail center (replacing Tianjin)
  [39.9042, 116.4074], // Beijing – political seat (Zhang Zuolin)
  [38.307606, 116.853245], // Cangzhou
  [38.8686, 115.4849], // Baoding – former Zhili military center
  [40.0123, 119.7463], // Shanhaiguan – gateway to Manchuria
  [41.8745, 123.9290]  // Fushun – coal and industrial site (added for 20 coordinates)
],
  "Sun Chuanfang": [
    [34.264429, 117.198097],  // Xuzhou
    [32.400301, 119.437766],  // Yangzhou
    [31.999670, 120.887001],  // Nantong
    [32.481432, 119.916244],  // Taizhou
    [33.577176, 119.055703]   // Huaian
],
  "Yang Sen": [
    [30.67, 104.06], // Chengdu
    [29.5589499473871, 106.53024565635656]  // Meishan
],
  "Li Zhongren": [
    [23.137003, 113.266668], // Guangzhou
    [32.9190683994356, 117.39169484757065],  // Changsha
    [31.271561808489373, 121.45537477705425]  // Yueyang
  ],
"Feng Yuhsiang": [
    [34.27, 108.95], // Xi’an
    [36.58, 109.52], // Yanan
    [38.50, 106.20], // Yinchuan
    [40.82, 111.65]  // Hohhot
  ],
  "Yen Xishan": [
    [37.87, 112.55], // Taiyuan
[35.62, 111.40], // Houma
[40.13, 113.30], // Datong
[35.50, 112.85]  // Jincheng
  ],
  "Japanese": [
    [35.68, 139.76], // Tokyo
    [43.06, 141.35], // Sapporo
    [34.69, 135.50], // Osaka
    [33.59, 130.40], // Fukuoka
    [25.03, 121.56], // Taipei
    [37.55, 126.98], // Seoul
    [35.15, 136.91], // Nagoya
    [34.40, 132.45], // Hiroshima
    [46.968840040653575, 142.72517682145306], // Mukden
    [38.95, 121.60]  // Dalian
  ],
  "Communists": [
    [29.354643963790757, 113.11325116677665]  // Wuhan
  ],
  "French": [
    [10.77, 106.70]  // Saigon
  ],
  "American": [
    [14.60, 120.98],  // Manila
    [21.312944928800857, -157.8617662825102] // Honolulu
  ],
  "British": [
    [1.30, 103.85]   // Singapore
  ],
  "Soviet": [
    [43.12, 131.89], // Vladivostok
    [48.48, 135.08], // Khabarovsk
    [50.29, 127.53], // Blagoveshchensk
    [52.03, 113.50], // Chita
    [47.92, 106.92], // Ulaanbaatar
    [48.78760210970351, 132.92309849302853]  // Northern Sakhalin (Okha)
  ],
  "German": [
    [39.12, 117.20]  // Tianjin
  ],
  "Ma Clique": [
    [36.06, 103.83], // Lanzhou
    [36.62, 101.77], // Xining
  ],
  "Siam": [
    [14.60, 100.50]  // Bangkok
  ],
  "Wu Peifu": [
    [34.68, 112.44], // Luoyang
    [34.75, 113.65], // Zhengzhou
    [34.80, 114.30], // Kaifeng
    [32.10, 114.10]  // Xinyang
]
};

// --- ALLOW MOVING UNITS (DRAG & DROP) ---
function enableUnitDragging() {
  units.forEach(unit => {
    if (!unit.marker.dragging) {
      unit.marker.options.draggable = true;
      unit.marker.dragging.enable();
      unit.marker.on('dragend', function(e) {
        unit.latlng = [unit.marker.getLatLng().lat, unit.marker.getLatLng().lng];
      });
    }
  });
}

// Enable dragging for all units after adding a new one
const origAddUnitForCurrentFaction = addUnitForCurrentFaction;
addUnitForCurrentFaction = function() {
  origAddUnitForCurrentFaction();
  setTimeout(enableUnitDragging, 100); // Wait for marker to be added
};

// Place starting units for each faction at agreed coordinates, or random provinces they control (or center if none)
function placeStartingUnits() {
  for (const factionName in startingUnitsMap) {
    const count = startingUnitsMap[factionName];
    const coordsArr = startingUnitCoordinates[factionName] || [];
    const provinces = factions[factionName].provinces;
    for (let i = 0; i < count; i++) {
      let latlng = null;
      // Use agreed coordinate if available
      if (coordsArr[i]) {
        latlng = coordsArr[i];
      } else if (provinces && provinces.length > 0 && provinceLayer) {
        // Find a random province polygon
        const provName = provinces[Math.floor(Math.random() * provinces.length)];
        let found = false;
        provinceLayer.eachLayer(layer => {
          if (!found && layer.feature && layer.feature.properties.REGION === provName) {
            const bounds = layer.getBounds();
            // Pick a random point within the bounds
            const lat = bounds.getSouth() + Math.random() * (bounds.getNorth() - bounds.getSouth());
            const lng = bounds.getWest() + Math.random() * (bounds.getEast() - bounds.getWest());
            latlng = [lat, lng];
            found = true;
          }
        });
      }
      if (!latlng) {
        // Center of the map if no provinces or coordinates
        latlng = map.getCenter();
      }
      const marker = L.marker(latlng, {
        title: factionName,
        icon: L.divIcon({
          className: 'unit-marker',
          html: `<div style="background:${factions[factionName].color};width:6px;height:6px;border-radius:3px;border:2px solid #222"></div>`
        }),
        draggable: true // Allow marker to be dragged
      }).addTo(map);
      marker.on('dragend', function(ev) {
        const unit = units.find(u => u.marker === marker);
        if (unit) {
          unit.latlng = [marker.getLatLng().lat, marker.getLatLng().lng];
        }
      });
      units.push({
        faction: factionName,
        latlng: latlng,
        marker: marker
      });
    }
  }
  enableUnitDragging();
}

// Place starting units after map and provinces are loaded
const origFetch = fetch;
// --- VIEW-ONLY MAP MODE ---
// Call enableViewOnlyMode() to hide faction info panels and disable all controls for observers.
// Example: if (window.location.search.includes('viewonly')) enableViewOnlyMode();
function enableViewOnlyMode() {
  // Hide faction panels
  const panels = document.getElementById('faction-panels');
  if (panels) panels.style.display = 'none';
  // Hide next turn button and turn number
  const nextTurnBtn = document.getElementById('next-turn-btn');
  if (nextTurnBtn) nextTurnBtn.style.display = 'none';
  const turnNum = document.getElementById('turn-number');
  if (turnNum) turnNum.style.display = 'none';
  // Disable map click for province control
  if (provinceLayer) {
    provinceLayer.eachLayer(layer => {
      layer.off('click');
    });
  }
  // Disable adding/removing units
  placingUnit = true;
  // Optionally: disable dragging units
  units.forEach(u => {
    if (u.marker.dragging) u.marker.dragging.disable();
  });
}

// Auto-enable view-only mode if "?viewonly" is in the URL
if (window.location.search.includes('viewonly')) enableViewOnlyMode();

fetch = function(...args) {
  return origFetch(...args).then(res => {
    if (args[0].includes('geojson')) {
      return res.clone().json().then(data => {
        setTimeout(placeStartingUnits, 500);

        // --- INCOME BOOSTS FOR EACH FACTION (set to zero for now) ---
        if (factions["Nanjing Nationalists"]) {
          factions["Nanjing Nationalists"].income = Math.round((factions["Nanjing Nationalists"].income + 1) * 100) / 100;
        }
        if (factions["Wuhan Nationalists"]) {
          factions["Wuhan Nationalists"].income = Math.round((factions["Wuhan Nationalists"].income + 0) * 100) / 100;
        }
        if (factions["Fengtian Faction"]) {
          factions["Fengtian Faction"].income = Math.round((factions["Fengtian Faction"].income + 0) * 100) / 100;
        }
        if (factions["Sun Chuanfang"]) {
          factions["Sun Chuanfang"].income = Math.round((factions["Sun Chuanfang"].income + 0) * 100) / 100;
        }
        if (factions["Yang Sen"]) {
          factions["Yang Sen"].income = Math.round((factions["Yang Sen"].income + 0) * 100) / 100;
        }
        if (factions["Li Zhongren"]) {
          factions["Li Zhongren"].income = Math.round((factions["Li Zhongren"].income + 0) * 100) / 100;
        }
        if (factions["Feng Yuhsiang"]) {
          factions["Feng Yuhsiang"].income = Math.round((factions["Feng Yuhsiang"].income + 0) * 100) / 100;
        }
        if (factions["Yen Xishan"]) {
          factions["Yen Xishan"].income = Math.round((factions["Yen Xishan"].income + 0) * 100) / 100;
        }
        if (factions["Japanese"]) {
          factions["Japanese"].income = Math.round((factions["Japanese"].income + 0) * 100) / 100;
        }
        if (factions["Communists"]) {
          factions["Communists"].income = Math.round((factions["Communists"].income + 1.6) * 100) / 100;
        }
        if (factions["French"]) {
          factions["French"].income = Math.round((factions["French"].income + 2) * 100) / 100;
        }
        if (factions["American"]) {
          factions["American"].income = Math.round((factions["American"].income + 3.5) * 100) / 100;
        }
        if (factions["British"]) {
          factions["British"].income = Math.round((factions["British"].income + 1) * 100) / 100;
        }
        if (factions["Soviet"]) {
          factions["Soviet"].income = Math.round((factions["Soviet"].income + 5) * 100) / 100;
        }
        if (factions["German"]) {
          factions["German"].income = Math.round((factions["German"].income + 1) * 100) / 100;
        }
        if (factions["Ma Clique"]) {
          factions["Ma Clique"].income = Math.round((factions["Ma Clique"].income + 0) * 100) / 100;
        }
        if (factions["Siam"]) {
          factions["Siam"].income = Math.round((factions["Siam"].income + 0) * 100) / 100;
        }
        return res;
      });
    }
    return res;
  });
};

// Patch updateFactionInfo to round income and money display

document.getElementById('faction-panels').style.display = 'flex';
document.getElementById('faction-details').style.order = 2;
document.getElementById('faction-manager').style.order = 1;

initializeDefaultFactions();
updateFactionList();
updateFactionInfo();

function initializeDefaultFactions() {
  const defaults = {
    "Nanjing Nationalists": '#0007ccff',
    "Wuhan Nationalists": '#3396ccff',
    "Fengtian Faction": '#cc9900',
    "Sun Chuanfang": '#ff9900',
    "Yang Sen": '#669900',
    "Li Zhongren": '#999900',
    "Feng Yuhsiang": '#996633',
    "Yen Xishan": '#66cca0ff',
    "Japanese": '#f66666ff',
    "Communists": '#ff0000',
    "French": '#7d7df9ff',
    "American": '#003366ff',
    "British": '#660099ff',
    "Soviet": '#7f0404ff',
    "German": '#080808ff',
    "Ma Clique": '#888344ff',
    "Siam": '#d4af37ff',
    "Wu Peifu": '#195026ff'
  };

  const startingMoneyMap = {
    "Nanjing Nationalists": 15,
    "Wuhan Nationalists": 6,
    "Fengtian Faction": 20,
    "Sun Chuanfang": 4,
    "Yang Sen": 1.5,
    "Li Zhongren": 1,
    "Feng Yuhsiang": 5,
    "Yen Xishan": 3,
    "Japanese": 50,
    "Communists": 0.2,
    "French": 5,
    "American": 10,
    "British": 15,
    "Soviet": 8,
    "German": 3,
    "Ma Clique": 0.7,
    "Siam": 7,
    "Wu Peifu": 0.1
  };

const provinceMap = {
  "Nanjing Nationalists": ["Zhejiang", "Anhui", "Jiangxi", "Fujian", "Shanghai", "Nanjing", "Xiamen"],
  "Wuhan Nationalists": ["Hubei", "Guizhou", "Hunan", "Changsha", "Wuhan", "Nanchang"],
  "Fengtian Faction": ["Fengtian", "Jilin", "Heilongjiang", "Zhili", "Chahar", "Beijing", "Tianjin", "Mukden", "Harbin", "Jinan", "Shandong", "Qingdao"],
  "Sun Chuanfang": ["Jiangsu"],
  "Yang Sen": ["Sichuan", "Chuanbian", "Chongqing"],
  "Li Zhongren": ["Guangxi", "Guangdong", "Hainan", "Guangzhou"],
  "Feng Yuhsiang": ["Suiyuan", "Shaanxi"],
  "Yen Xishan": ["Shanxi"],
  "Japanese": ["Taiwan", "Rehe", "Hokkaido", "Kyushu", "Kanto", "Kansai", "Chubu", "Sakhalin", "Chugoku", "Tohoku", "Shikoku", "North Korea", "South Korea", "Keijo"],
  "French": ["North Vietnam", "Central Vietnam", "South Vietnam", "Cambodia", "Laos"],
  "American": ["Philippines", "Hawaii"],
  "Communists": [],
  "British": ["Hong Kong", "Burma", "British Malaya", "British Borneo"],
  "Soviet": ["Outer Mongolia", "Primorsky", "Khabarovsk", "Amur", "Zabaykalsky"],
  "German": [],
  "Ma Clique": ["Xinjiang", "Qinghai", "Gansu", "Ningxia"],
  "Siam": ["Central Thailand", "South Thailand", "North Thailand", "Northeast Thailand"],
  "Wu Peifu": ["Henan", "Luoyang"]
};

  for (const name in defaults) {
    factions[name] = {
      color: defaults[name],
      income: 0,
      money: startingMoneyMap[name] ?? 0,
      provinces: provinceMap[name] || []
    };
    factions[name].income = factions[name].provinces.reduce((sum, prov) => {
      return sum + incomeLevels[provinceIncomeCategories[prov] ?? 4];
    }, 0);
  }
}

function updateFactionList() {
  const list = document.getElementById('faction-list');
  list.innerHTML = '';
  for (const name in factions) {
    const btn = document.createElement('button');
    btn.style.backgroundColor = factions[name].color;
    btn.textContent = name;
    btn.onclick = () => {
      currentFaction = name;
      updateFactionInfo();
    };
    list.appendChild(btn);
  }
}

function updateFactionInfo() {
  const info = document.getElementById('faction-details');
  info.innerHTML = '';
  if (!currentFaction) return;
  const faction = factions[currentFaction];
  const provList = faction.provinces.map(p => `<li>${p}</li>`).join('');
  info.innerHTML = `
    <h3 style="color:${faction.color}">${currentFaction}</h3>
    <b>Income:</b> ${faction.income} million 銀元/turn<br>
    <b>Total Money:</b> ${faction.money} million 銀元<br>
    <b>Provinces Controlled:</b> ${faction.provinces.length}<br>
    <b>Units Controlled:</b> ${units.filter(u => u.faction === currentFaction).length}<br>
    <ul>${provList}</ul>
  `;
}

function nextTurn() {
  turn++;
  for (const name in factions) {
    factions[name].money += factions[name].income;
    factions[name].money -= factions[name].upkeep;
  }
  document.getElementById('turn-number').textContent = `Turn: ${turn}`;
  updateFactionInfo();
}

let provinceLayer;

fetch('east_asia_cleaned_japan_vietnam.geojson')
  .then(res => res.json())
  .then(data => {
    data.features.forEach(f => {
      const region = f.properties.REGION;
      f.properties.income = provinceIncomeCategories[region] ?? 4;
      for (const [factionName, faction] of Object.entries(factions)) {
        if (faction.provinces.includes(region)) {
          f.properties.controlledBy = factionName;
          break;
        }
      }
    });

    provinceLayer = L.geoJSON(data, {
      style: feature => {
        const faction = feature.properties.controlledBy;
        return {
          color: '#666',
          weight: 1,
          fillOpacity: 0.4,
          fillColor: faction && factions[faction] ? factions[faction].color : '#ccc'
        };
      },
      onEachFeature: (feature, layer) => {
        layer.on('click', () => {
          if (!currentFaction || placingUnit) return;
          const region = feature.properties.REGION || 'Unknown';
          const incomeLevel = feature.properties.income || 4;
          layer.setStyle({ fillColor: factions[currentFaction].color });
          feature.properties.controlledBy = currentFaction;
          if (!factions[currentFaction].provinces.includes(region)) {
            factions[currentFaction].provinces.push(region);
            factions[currentFaction].income += incomeLevels[incomeLevel];
          }
          updateFactionInfo();
        });
      }
    }).addTo(map);
  });
