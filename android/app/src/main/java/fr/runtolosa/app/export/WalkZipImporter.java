package fr.runtolosa.app.export;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Remet dans files/walks/ les marches d'un zip produit par l'export.
 * Sans dépendance Android, pour être testable avec un simple JDK.
 *
 * Règles :
 *  - seules les entrées walks/<id>.json et walks/<id>.jsonl sont lues ; tout le reste est ignoré
 *    (et un id ne contient que lettres, chiffres, « - » et « _ », donc aucun chemin ne sort du dossier) ;
 *  - une marche déjà présente sur le téléphone n'est jamais écrasée ;
 *  - chaque fichier est d'abord écrit en .import.tmp puis renommé : une coupure ne laisse rien à moitié ;
 *  - une marche n'est gardée que si son .json (métadonnées) est dans le zip ;
 *  - treasures-state.json (trésors) et removed-segments.json (tronçons retirés) sont déposés
 *    à côté, en *.import.json : l'appli les fusionne avec l'état du téléphone (rien n'est écrasé).
 */
public final class WalkZipImporter {

    private static final Pattern ENTRY = Pattern.compile("^walks/([A-Za-z0-9_-]{1,100})\\.(json|jsonl)$");
    private static final long MAX_ENTRY_BYTES = 200L * 1024 * 1024;
    public static final String TREASURES = "treasures-state.json";
    public static final String TREASURES_IMPORT = "treasures-state.import.json";
    public static final String REMOVED = "removed-segments.json";
    public static final String REMOVED_IMPORT = "removed-segments.import.json";

    /** Résultat : marches ajoutées, et marches ignorées car déjà présentes. */
    public static final class Result {
        public final int imported;
        public final int skipped;
        Result(int imported, int skipped) {
            this.imported = imported;
            this.skipped = skipped;
        }
    }

    private WalkZipImporter() {
    }

    public static Result importZip(InputStream in, File walksDir) throws IOException {
        if (!walksDir.isDirectory() && !walksDir.mkdirs()) throw new IOException("Dossier des marches inaccessible");

        Set<String> existing = new HashSet<>();
        File[] present = walksDir.listFiles((d, n) -> n.endsWith(".json"));
        if (present != null) for (File f : present) existing.add(f.getName().substring(0, f.getName().length() - 5));

        Set<String> skipped = new HashSet<>();
        Set<String> withMeta = new HashSet<>();
        List<File> written = new ArrayList<>();
        byte[] buf = new byte[64 * 1024];
        try (ZipInputStream zip = new ZipInputStream(in)) {
            ZipEntry e;
            while ((e = zip.getNextEntry()) != null) {
                if (e.isDirectory()) continue;
                String side = e.getName().equals(TREASURES) ? TREASURES_IMPORT : e.getName().equals(REMOVED) ? REMOVED_IMPORT : null;
                if (side != null) {
                    File dest = new File(walksDir.getParentFile(), side);
                    File tmp = new File(walksDir.getParentFile(), side + ".tmp");
                    copy(zip, tmp, buf, e.getName());
                    if (!tmp.renameTo(dest)) throw new IOException("Écriture impossible : " + side);
                    continue;
                }
                Matcher m = ENTRY.matcher(e.getName());
                if (!m.matches()) continue;
                String id = m.group(1);
                if (existing.contains(id)) {
                    skipped.add(id);
                    continue;
                }
                File tmp = new File(walksDir, id + "." + m.group(2) + ".import.tmp");
                written.add(tmp);
                copy(zip, tmp, buf, e.getName());
                if (m.group(2).equals("json")) withMeta.add(id);
            }
        } catch (IOException ex) {
            for (File f : written) f.delete();
            throw ex;
        }

        // Validation faite : on renomme. Les traces sans métadonnées sont jetées.
        for (File tmp : written) {
            String name = tmp.getName().substring(0, tmp.getName().length() - ".import.tmp".length());
            String id = name.substring(0, name.lastIndexOf('.'));
            if (!withMeta.contains(id)) {
                tmp.delete();
                continue;
            }
            if (!tmp.renameTo(new File(walksDir, name))) throw new IOException("Écriture impossible : " + name);
        }
        return new Result(withMeta.size(), skipped.size());
    }

    private static void copy(ZipInputStream zip, File dest, byte[] buf, String name) throws IOException {
        long total = 0;
        try (OutputStream out = new FileOutputStream(dest)) {
            int n;
            while ((n = zip.read(buf)) != -1) {
                total += n;
                if (total > MAX_ENTRY_BYTES) throw new IOException("Fichier trop gros dans le zip : " + name);
                out.write(buf, 0, n);
            }
        }
    }
}
