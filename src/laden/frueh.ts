// STRUKTUR K355: fetch-Schlange als erster Seiteneffekt der Entry laden,
// damit auch Modul-Top-Level-Fetches (gen-fx -> fx-bake.json) zurueckgehalten werden.
import { installiereFetchSchlange } from "./fetch";
installiereFetchSchlange();
