import type { Metadata } from "next";
import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { rulesLastChecked } from "@/lib/occasions";
import { longDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <VStack gap={4} maxWidth={720}>
      <Heading level={1}>Privacy</Heading>
      <Text type="body">
        The app has no accounts. Your clothes, photos, body measurements, wear log and outfit plans are stored in
        your own browser (IndexedDB) and are not sent to our server. A backup file you download contains the same
        data; keep it somewhere private.
      </Text>
      <Text type="body">
        Photos are shrunk and saved in your browser. The main color is read from the photo on your device. No photo
        is uploaded, and no AI service sees it.
      </Text>
      <Text type="body">
        &ldquo;Add from photos&rdquo; cuts the clothing out of a photo on your device. The first time you use it,
        your browser downloads three models from huggingface.co (about 250 MB, saved in this browser). That
        download is an ordinary request to huggingface.co, which sees your IP address and browser like any website
        you visit, but it carries no photo and no wardrobe data; the photos are still processed on your device. Only
        the cut-out is saved. If you choose &ldquo;Use the whole photo&rdquo;, a downscaled copy of the photo is
        saved instead, on this device only.
      </Text>
      <Text type="body">
        When you look for a replacement, the server receives only the search: the kind of item, the size label, the
        color, the brand and a price cap (for example &ldquo;Levi&apos;s jeans, size 32, indigo, under $150&rdquo;).
        It never receives your measurements. It passes that search to the eBay Browse API, keeps a copy for up to
        15 minutes so repeat searches are fast, and counts searches per IP address for one hour to prevent abuse.
        Buying happens on eBay, under eBay&apos;s privacy policy.
      </Text>
      <Text type="body">
        Try on draws the mannequin on this device, so your photos and measurements are not uploaded. Listing photos
        are shown beside the mannequin, not on it, and load from eBay&apos;s image server when shown, so eBay&apos;s image
        host sees your IP address like any image request.
      </Text>
      <Text type="body">
        Size charts come from each brand&apos;s public size guide, with a link to the source. The site sets no
        cookies, uses no analytics or session recording, and loads its fonts from this site. &ldquo;Delete all my
        data&rdquo; on My measurements erases everything the app saved in this browser.
      </Text>
      <Text type="body">
        Outfit rules come from published dress-code guides, each linked under &ldquo;Why this works&rdquo;. They are
        applied on your device. {`Rules last checked: ${longDate(rulesLastChecked())}`}
      </Text>
    </VStack>
  );
}
