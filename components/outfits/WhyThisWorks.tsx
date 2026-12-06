import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { longDate } from "@/lib/dates";
import type { OccasionRules } from "@/lib/occasions";

/** The rules an outfit used, one sentence each, with the source of each as a link (spec 6.4). */
export default function WhyThisWorks({ rules, ruleIds }: { rules: OccasionRules; ruleIds: string[] }) {
  const used = ruleIds.filter((id) => rules.rules[id]);
  if (!used.length) return null;
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text type="label">Why this works</Text>}>
      <VStack gap={4} paddingBlock={3} role="list" aria-label="Rules this outfit follows">
        {used.map((id) => {
          const rule = rules.rules[id];
          const src = rules.sources[rule.source];
          return (
            <VStack key={id} gap={1} role="listitem">
              <Text type="body">{rule.text}</Text>
              {src && (
                <Link href={src.url} target="_blank" rel="noopener noreferrer" type="supporting">
                  {`${src.publisher}: ${src.title} (${longDate(src.updated ?? src.published)})`}
                </Link>
              )}
            </VStack>
          );
        })}
      </VStack>
    </Collapsible>
  );
}
