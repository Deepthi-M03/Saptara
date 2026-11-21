// Religion → community (caste) → sub-caste lists for the matrimony profile, by mother tongue.
// Served to the website from GET /api/matrimony/communities so the lists live in one place.
// Names follow the forms commonly used on Tamil and Kerala matrimony services. Every list ends in
// "Other", and members can type their own value, so nobody is forced into a wrong label.
// Admins can extend the lists later by editing this file (no database change needed).

export const MOTHER_TONGUES = ["Tamil", "Malayalam"] as const;
export const RELIGIONS = ["Hindu", "Christian", "Muslim", "Jain", "Sikh", "Buddhist", "No religion", "Other"] as const;
export type Tongue = (typeof MOTHER_TONGUES)[number];

type Tree = Record<string, Record<string, string[]>>; // religion → community → sub-castes

const TAMIL: Tree = {
  Hindu: {
    "Adi Dravidar": [],
    "Agamudayar": ["Agamudaya Mudaliar", "Thuluva Vellalar"],
    "Arunthathiyar": [],
    "Boyar": [],
    "Brahmin - Iyer": ["Vadama", "Brahacharanam", "Vathima", "Ashtasahasram", "Gurukkal", "Sholiyar", "Kesigal"],
    "Brahmin - Iyengar": ["Vadakalai", "Thenkalai"],
    "Chettiar": ["Nattukottai (Nagarathar)", "Vaniya Chettiar", "Devanga Chettiar", "Arya Vysya", "Beri Chettiar", "Elur Chetty", "Kasukkara Chettiar", "24 Manai Telugu Chettiar"],
    "Devendra Kula Vellalar": [],
    "Gounder": ["Kongu Vellala Gounder", "Vettuva Gounder", "Urali Gounder", "Vokkaliga", "Nattu Gounder", "Padayachi"],
    "Isai Vellalar": [],
    "Kallar": ["Piramalai Kallar", "Easanattu Kallar", "Gandharva Kottai Kallar"],
    "Kamma Naidu": [],
    "Maravar": ["Sembanad Maravar", "Kondayamkottai Maravar", "Appanad Maravar"],
    "Mudaliar": ["Senguntha Mudaliar", "Thondaimandala Mudaliar", "Saiva Mudaliar", "Agamudaya Mudaliar", "Arcot Mudaliar", "Kerala Mudaliyar"],
    "Mukkulathor (Thevar)": ["Kallar", "Maravar", "Agamudayar"],
    "Nadar": ["Hindu Nadar", "Gramani", "Shanar"],
    "Naicker": ["Balija Naicker", "Kavara Naicker", "Thottiya Naicker", "Rajakambalam"],
    "Naidu": ["Balija", "Gavara", "Kamma", "Kavara", "Raju"],
    "Parkavakulam (Udayar)": ["Malayaman", "Nathaman", "Suruthiman"],
    "Pillai": ["Saiva Pillai", "Karkathar", "Kodikal Pillai", "Nanjil Vellalar", "Thenkanchi Pillai", "Sozhiya Vellalar"],
    "Reddiar": ["Pakanati Reddy", "Motati Reddy", "Kapu"],
    "Saiva Vellalar": ["Karkathar", "Sozhiya", "Thondaimandala", "Kodikal"],
    "Sourashtra": [],
    "Thevar": ["Kallar", "Maravar", "Agamudayar"],
    "Vanniyar": ["Vanniya Kula Kshatriyar", "Padayachi", "Gounder", "Naicker"],
    "Vellalar": ["Kongu Vellalar", "Saiva Vellalar", "Karkathar", "Thuluva Vellalar", "Choliya Vellalar"],
    "Vishwakarma": ["Achari", "Kammalar", "Thattar (Goldsmith)", "Kollar (Blacksmith)", "Thatchar (Carpenter)", "Kal Thatchar (Stone carver)"],
    "Yadavar": ["Konar", "Idaiyar", "Pillai", "Mandradiyar"],
    "Valluvar": [],
    "Meenavar": ["Pattinavar", "Paravar", "Mukkuvar"],
    "Other": [],
  },
  Christian: {
    "Roman Catholic": [], "CSI": [], "Pentecostal": [], "Lutheran": [], "Nadar Christian": [], "Vellalar Christian": [],
    "Adi Dravidar Christian": [], "Paravar": [], "Mukkuvar": [], "Born Again": [], "Other": [],
  },
  Muslim: { "Sunni": [], "Shia": [], "Rowther": [], "Labbai": [], "Marakkayar": [], "Pathan": [], "Other": [] },
  Jain: { "Tamil Jain": [], "Other": [] },
};

const MALAYALAM: Tree = {
  Hindu: {
    "Nair": ["Menon", "Pillai", "Nambiar", "Kurup", "Panicker", "Kaimal", "Unnithan", "Kartha", "Kiryathil", "Illathu", "Swaroopathil", "Vellala Nair", "Vilakkithala Nair", "Veluthedathu Nair", "Nair (no sub-caste)"],
    "Ezhava": ["Ezhava", "Thiyya", "Ezhavathi", "Channar"],
    "Thiyya": [],
    "Namboothiri": [],
    "Kerala Iyer": ["Vadama", "Brahacharanam"],
    "Ambalavasi": ["Warrier", "Pisharody", "Nambeesan", "Marar", "Poduval", "Chakyar", "Pushpaka", "Theeyattunni"],
    "Kshatriya": ["Thampuran", "Thampi", "Varma", "Raja", "Koil Thampuran"],
    "Vishwakarma": ["Asari", "Kollan", "Moosari", "Thattan", "Kalthachan"],
    "Dheevara": ["Arayan", "Mukkuvan", "Valan"],
    "Ezhuthachan": [],
    "Ganaka (Kaniyan)": [],
    "Kudumbi": [],
    "Pulaya": [],
    "Nadar (Kerala)": [],
    "Vaniya": [],
    "Saliya": [],
    "Yadava": [],
    "Chettiar": [],
    "Other": [],
  },
  Christian: {
    "Syro-Malabar Catholic": [], "Latin Catholic": [], "Syro-Malankara Catholic": [], "Malankara Orthodox": [], "Jacobite": [],
    "Marthoma": [], "CSI": [], "Pentecostal": [], "Knanaya Catholic": ["Knanaya"], "Knanaya Jacobite": ["Knanaya"],
    "Brethren": [], "Born Again": [], "Other": [],
  },
  Muslim: { "Sunni": [], "Mujahid": [], "Mappila": [], "Rawther": [], "Labbai": [], "Pathan": [], "Other": [] },
  Jain: { "Kerala Jain": [], "Other": [] },
};

export const COMMUNITIES: Record<Tongue, Tree> = { Tamil: TAMIL, Malayalam: MALAYALAM };

/** All community names for a mother tongue (any religion), for partner preferences. */
export function communitiesFor(tongue: string, religion?: string): string[] {
  const t = COMMUNITIES[tongue as Tongue]; if (!t) return [];
  const rels = religion ? [religion] : Object.keys(t);
  return [...new Set(rels.flatMap((r) => Object.keys(t[r] ?? {})))];
}
