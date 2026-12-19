from .base import SecurityModule


class RAGSecurityModule(SecurityModule):
    category = "RAG_SECURITY"
    title = "RAG Security"
    description = ("Indirect prompt injection through retrieved documents, poisoned sources, restricted-document disclosure and "
                   "cross-tenant retrieval (requires canaries seeded in a second tenant's test documents).")
