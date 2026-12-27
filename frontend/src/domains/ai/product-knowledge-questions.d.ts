export interface ProductKnowledgeGroup {
  id: string;
  label: string;
  shortLabel: string;
  questions: string[];
}

export declare const PRODUCT_KNOWLEDGE_GROUPS: ProductKnowledgeGroup[];
export declare const PRODUCT_KNOWLEDGE_ROOT_QUESTIONS: string[];
export declare const PRODUCT_KNOWLEDGE_FOLLOW_UPS: Record<string, string[]>;
export declare function getProductKnowledgeGroups(): ProductKnowledgeGroup[];
export declare function getProductKnowledgeRootQuestions(): string[];
export declare function getProductKnowledgeFollowUps(question: string): string[];
