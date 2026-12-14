import { db } from "../firebase-config.js";
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let scadenzeCaricate = [];

document.addEventListener("DOMContentLoaded", async () => {
  await caricaScadenze();

  // Gestione Modale Pop-up (Nuova o Modifica)
  const modal = document.getElementById("modal-scadenza");
  const openBtn = document.getElementById("open-modal-btn");
  const closeBtn = document.getElementById("close-modal-btn");
  const cancelBtn = document.getElementById("cancel-modal-btn");
  const formScadenza = document.getElementById("form-scadenza");
  const modalTitle = document.getElementById("modal-scadenza-title");
  const idEditInput = document.getElementById("scadenza-id-edit");
  const submitBtn = document.getElementById("btn-salva-scadenza");

  function toggleModal(open, scadenzaEdit = null) {
    if (!modal) return;

    if (open) {
      modal.classList.add("active");
      if (scadenzaEdit) {
        if (modalTitle) modalTitle.textContent = "Modifica Scadenza";
        if (submitBtn) submitBtn.textContent = "Salva Modifiche";
        if (idEditInput) idEditInput.value = scadenzaEdit.id;
        document.getElementById("titolo").value = scadenzaEdit.titolo || "";
        document.getElementById("importo").value = scadenzaEdit.importo ?? "";
        document.getElementById("data").value = scadenzaEdit.data || "";
      } else {
        if (modalTitle) modalTitle.textContent = "Nuova Scadenza";
        if (submitBtn) submitBtn.textContent = "Salva Scadenza";
        if (idEditInput) idEditInput.value = "";
        if (formScadenza) formScadenza.reset();
      }
    } else {
      modal.classList.remove("active");
      if (formScadenza) formScadenza.reset();
      if (idEditInput) idEditInput.value = "";
      if (modalTitle) modalTitle.textContent = "Nuova Scadenza";
      if (submitBtn) submitBtn.textContent = "Salva Scadenza";
    }
  }

  window.apriModificaScadenza = (id) => {
    const trovata = scadenzeCaricate.find(s => s.id === id);
    if (trovata) toggleModal(true, trovata);
  };

  if (openBtn) openBtn.addEventListener("click", () => toggleModal(true));
  if (closeBtn) closeBtn.addEventListener("click", () => toggleModal(false));
  if (cancelBtn) cancelBtn.addEventListener("click", () => toggleModal(false));
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) toggleModal(false);
    });
  }

  // Salvataggio Nuova o Modifica Scadenza su Firestore
  if (formScadenza) {
    formScadenza.addEventListener("submit", async (e) => {
      e.preventDefault();

      const idEdit = idEditInput ? idEditInput.value : "";
      const titolo = document.getElementById("titolo").value.trim();
      const importo = parseFloat(document.getElementById("importo").value);
      const data = document.getElementById("data").value;

      try {
        if (idEdit) {
          await updateDoc(doc(db, "scadenze", idEdit), {
            titolo,
            importo,
            data
          });
        } else {
          const creatore = localStorage.getItem("sitoFamiglia_user") || "Famiglia";
          const creatoIl = new Date().toISOString();
          await addDoc(collection(db, "scadenze"), {
            titolo,
            importo,
            data,
            creatore,
            creatoIl
          });
        }

        toggleModal(false);
        await caricaScadenze();
      } catch (err) {
        console.error("Errore salvataggio scadenza:", err);
        alert("Errore durante il salvataggio della scadenza.");
      }
    });
  }

  // GESTIONE OCR (Tesseract.js con supporto fotocamera / galleria)
  const ocrInput = document.getElementById("ocr-file-input");
  const ocrStatus = document.getElementById("ocr-status");

  if (ocrInput) {
    ocrInput.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      if (ocrStatus) {
        ocrStatus.style.display = "block";
        ocrStatus.textContent = "Analisi OCR in corso... estrazione dati dalla foto.";
      }

      try {
        const result = await Tesseract.recognize(file, 'ita+eng', {
          logger: m => console.log(m)
        });

        const text = result.data.text;
        console.log("Testo estratto OCR:", text);

        const importoMatch = text.match(/(?:totale|eur|€)?\s*(\d+[\.,]\d{2})/i);
        if (importoMatch && importoMatch[1]) {
          const importoPulito = importoMatch[1].replace(',', '.');
          document.getElementById("importo").value = importoPulito;
        }

        const dataMatch = text.match(/(\d{2})[\/\-](\d{2})[\/\-](\d{4})/);
        if (dataMatch) {
          const [_, gg, mm, aaaa] = dataMatch;
          document.getElementById("data").value = `${aaaa}-${mm}-${gg}`;
        }

        if (text.toLowerCase().includes("enel") || text.toLowerCase().includes("luce")) {
          document.getElementById("titolo").value = "Bolletta Luce";
        } else if (text.toLowerCase().includes("gas") || text.toLowerCase().includes("iren") || text.toLowerCase().includes("snam")) {
          document.getElementById("titolo").value = "Bolletta Gas";
        } else {
          document.getElementById("titolo").value = "Scansione Bolletta";
        }

        if (ocrStatus) {
          ocrStatus.textContent = "OCR completato con successo!";
          setTimeout(() => { ocrStatus.style.display = "none"; }, 4000);
        }

      } catch (err) {
        console.error("Errore OCR:", err);
        if (ocrStatus) {
          ocrStatus.textContent = "Errore durante la lettura OCR.";
          setTimeout(() => { ocrStatus.style.display = "none"; }, 4000);
        }
      }
    });
  }
});

// Caricamento e calcolo totale
async function caricaScadenze() {
  const listaContainer = document.getElementById("lista-scadenze-completa");
  const totaleImportoSpan = document.getElementById("totale-importo");
  if (!listaContainer) return;

  try {
    const snap = await getDocs(collection(db, "scadenze"));
    listaContainer.innerHTML = "";
    scadenzeCaricate = [];

    if (snap.empty) {
      listaContainer.innerHTML = `<p style="color: #666;">Nessuna scadenza presente.</p>`;
      if (totaleImportoSpan) totaleImportoSpan.textContent = "€ 0.00";
      return;
    }

    const oggi = new Date();
    oggi.setHours(0, 0, 0, 0);

    const scadenze = [];
    let sommaTotale = 0;

    snap.forEach(docSnap => {
      const data = docSnap.data();
      const importoNum = parseFloat(data.importo || 0);
      sommaTotale += importoNum;

      const dataScadenza = new Date(data.data);
      dataScadenza.setHours(0, 0, 0, 0);

      const diffTime = dataScadenza.getTime() - oggi.getTime();
      const diffDays = Math.round(diffTime / (1000 * 3600 * 24));

      scadenze.push({
        id: docSnap.id,
        ...data,
        diffDays
      });
    });

    scadenzeCaricate = scadenze;

    if (totaleImportoSpan) {
      totaleImportoSpan.textContent = `€ ${sommaTotale.toFixed(2)}`;
    }

    scadenze.sort((a, b) => a.diffDays - b.diffDays);

    scadenze.forEach(item => {
      let classeColore = "scadenza-verde";
      let statoTesto = "";

      if (item.diffDays < 0) {
        classeColore = "scadenza-rosso";
        statoTesto = "Scaduta";
      } else if (item.diffDays <= 7) {
        classeColore = "scadenza-rosso";
        statoTesto = `Tra ${item.diffDays} gg`;
      } else if (item.diffDays <= 14) {
        classeColore = "scadenza-giallo";
        statoTesto = `Tra ${item.diffDays} gg`;
      } else {
        classeColore = "scadenza-verde";
        statoTesto = `Tra ${item.diffDays} gg`;
      }

      if (item.diffDays === 0) statoTesto = "Scade Oggi";

      const dataFormattata = item.data ? item.data.split("-").reverse().join("-") : "";
      const importoFormatted = parseFloat(item.importo || 0).toFixed(2);

      const li = document.createElement("li");
      li.className = `scadenza-item ${classeColore}`;
      li.innerHTML = `
        <div class="scadenza-info">
          <span class="scadenza-titolo">${item.titolo} € ${importoFormatted}</span>
          <span class="scadenza-dettaglio">${dataFormattata} (${item.creatore || 'Anonimo'}) - ${statoTesto}</span>
        </div>
        <div class="scadenza-actions" style="display: flex; align-items: center; gap: 8px;">
          <button type="button" class="btn-edit" data-id="${item.id}" title="Modifica scadenza" style="background: transparent; border: none; color: #2563eb; cursor: pointer; font-size: 1rem; padding: 6px;">
            <i class="fas fa-pen"></i>
          </button>
          <button type="button" class="btn-delete" data-id="${item.id}" title="Elimina scadenza">
            <i class="fas fa-trash-alt"></i>
          </button>
        </div>
      `;
      listaContainer.appendChild(li);
    });

    const editButtons = listaContainer.querySelectorAll(".btn-edit");
    editButtons.forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.getAttribute("data-id");
        window.apriModificaScadenza(id);
      });
    });

    const deleteButtons = listaContainer.querySelectorAll(".btn-delete");
    deleteButtons.forEach(btn => {
      btn.addEventListener("click", async (e) => {
        const id = e.currentTarget.getAttribute("data-id");
        if (confirm("Vuoi davvero eliminare questa scadenza?")) {
          try {
            await deleteDoc(doc(db, "scadenze", id));
            await caricaScadenze();
          } catch (err) {
            console.error("Errore eliminazione:", err);
            alert("Impossibile eliminare la scadenza.");
          }
        }
      });
    });

  } catch (err) {
    console.error("Errore caricamento scadenze:", err);
    listaContainer.innerHTML = `<p style="color: #dc3545;">Errore caricamento dati da Firestore.</p>`;
  }
}
