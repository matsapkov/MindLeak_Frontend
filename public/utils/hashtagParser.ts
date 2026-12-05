// utils/hashtagParser.ts
export class HashtagParser {
    /**
     * Заменяет хештеги в тексте на HTML-ссылки
     */
    static replaceHashtagsWithLinks(text: string): string {
        if (!text) return '';
        
        // Обновляем регулярное выражение для поддержки русских букв
        const hashtagRegex = /#([\w\u0400-\u04FF]+)/g;
        const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return escaped.replace(hashtagRegex, (match, tag) => {
            return `<a href="/search?q=%23${encodeURIComponent(tag)}" class="hashtag-link" data-hashtag="${tag}">${match}</a>`;
        });
        
    }

    /**
     * Проверяет, является ли запрос поиском по хештегу
     */
    static isHashtagSearch(query: string): boolean {
        return query.startsWith('#');
    }

    /**
     * Извлекает чистый хештег из поискового запроса
     */
    static extractHashtagFromQuery(query: string): string {
        return query.startsWith('#') ? query.substring(1) : query;
    }
}
