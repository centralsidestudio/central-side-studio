#!/usr/bin/env bash
# CENTRAL SIDE Studio — recupera le foto mancanti dal carosello Instagram.
# Le foto 1 (sala blu) e il logo sono già in public/img/.
# Mancano: slide-2.jpg (microfono/cuffie), slide-4.jpg (postazione con neon),
# slide-6.jpg (madonna della chitarra, banner).
#
# Come prenderle (Instagram non espone gli URL diretti delle foto del carosello):
# 1. Apri https://www.instagram.com/p/DU235kgiGZk/ nel browser.
# 2. Scorri il carosello fino alla foto 2, clic destro sull'immagine > "Salva immagine con nome"
#    e salvala come public/img/slide-2.jpg (stessa cosa per la 4 e la 6).
#    In alternativa, da DevTools (F12) > scheda Rete/Elements, copia l'URL "scontent.cdninstagram.com"
#    dell'immagine e scaricalo con: curl -L -o public/img/slide-2.jpg "URL"
# 3. Ricarica il sito: banner e striscia foto compaiono da soli.
#    Se un file manca, il sito lo nasconde in automatico e il banner resta nero con logo e titolo.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in slide-2 slide-4 slide-6; do
  if [ -f "public/img/$f.jpg" ]; then echo "OK  public/img/$f.jpg"; else echo "MANCA  public/img/$f.jpg"; fi
done
