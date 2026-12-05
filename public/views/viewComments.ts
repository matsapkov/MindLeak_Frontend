import { ajax } from '../modules/ajax';
import { loginStore } from '../stores/storeLogin';
import { LoginFormView } from './viewLogin';

interface CommentRow {
    id: string;
    reply_to: string | null;
    user_id: string;
    author_name: string;
    author_avatar: string;
    content: string;
    created_at: string;
}

interface Branch {
    comment: CommentRow;
    replies: Branch[];
}

const dates = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const plural = new Intl.PluralRules('ru');
const avatarFallback = '/img/defaultAvatar.jpg';

function element<T extends keyof HTMLElementTagNameMap>(tag: T, style: string, text?: string): HTMLElementTagNameMap[T] {
    const node = document.createElement(tag);
    node.className = style;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(text: string, handler: () => void): HTMLButtonElement {
    const node = element('button', 'discussion__action', text);
    node.type = 'button';
    node.addEventListener('click', handler);
    return node;
}

function isComment(value: unknown): value is CommentRow {
    if (!value || typeof value !== 'object') return false;
    const row = value as Partial<CommentRow>;
    return typeof row.id === 'string' && row.id.length > 0 && typeof row.content === 'string';
}

function makeBranches(comments: Iterable<CommentRow>): Branch[] {
    const nodes = new Map<string, Branch>();
    for (const comment of comments) nodes.set(comment.id, { comment, replies: [] });
    const roots: Branch[] = [];
    for (const node of nodes.values()) {
        const parent = nodes.get(node.comment.reply_to);
        if (parent && parent !== node) parent.replies.push(node);
        else roots.push(node);
    }
    return roots;
}

export class CommentView {
    private readonly list = element('div', 'discussion__list');
    private readonly counter = element('output', 'discussion__total');
    private readonly comments = new Map<string, CommentRow>();
    private readonly collapsed = new Set<string>();
    private readonly openComposers = new Set<string>();
    private readonly drafts = new Map<string, string>();
    private readonly sending = new Set<string>();
    private loading = false;
    private loginOpening = false;
    private destroyed = false;

    constructor(private container: HTMLElement, private postId: string, private onCount: (count: number) => void) {}

    init(): void {
        const heading = element('h2', 'discussion__heading', 'Обсуждение');
        heading.id = 'discussion-title';
        this.counter.setAttribute('aria-label', 'Всего реплик');
        this.counter.setAttribute('aria-live', 'polite');
        heading.append(' ', this.counter);
        this.container.setAttribute('aria-labelledby', heading.id);
        this.container.append(heading, this.composer(null), this.list);
        void this.load();
    }

    private async load(): Promise<void> {
        if (this.loading) return;
        this.loading = true;
        this.list.replaceChildren(element('p', 'discussion__status', 'Загружаем комментарии…'));
        this.list.setAttribute('aria-busy', 'true');
        const result = await ajax.get(`/comments?articleId=${encodeURIComponent(this.postId)}`);
        if (this.destroyed) return;
        this.loading = false;
        this.list.removeAttribute('aria-busy');
        const rows: unknown = result.data?.comments;
        if (result.status !== 200 || !result.data || (rows != null && !Array.isArray(rows))) {
            this.list.replaceChildren(
                element('p', 'discussion__status', 'Не удалось загрузить комментарии. Попробуйте ещё раз.'),
                button('Повторить', () => void this.load())
            );
            return;
        }
        this.comments.clear();
        for (const row of Array.isArray(rows) ? rows : []) {
            if (isComment(row)) this.comments.set(row.id, row);
        }
        this.render();
    }

    private render(): void {
        const roots = makeBranches(this.comments.values());
        this.list.replaceChildren(...roots.map(branch => this.renderBranch(branch, 0)));
        if (!roots.length) this.list.append(element('p', 'discussion__status', 'Комментариев пока нет.'));
        this.counter.value = String(this.comments.size);
        this.onCount(this.comments.size);
    }

    private renderBranch(branch: Branch, depth: number): HTMLElement {
        const { comment, replies } = branch;
        const node = element('div', 'discussion__branch');
        const row = element('article', 'discussion__row');
        const avatar = element('img', 'discussion__avatar');
        avatar.src = comment.author_avatar || avatarFallback;
        avatar.alt = '';
        avatar.addEventListener('error', () => { avatar.src = avatarFallback; }, { once: true });
        const copy = element('div', 'discussion__copy');
        const meta = element('div', 'discussion__meta');
        const name = element('a', 'discussion__author', comment.author_name || 'Пользователь');
        name.href = `/profile?id=${encodeURIComponent(comment.user_id || '')}`;
        meta.append(name);
        const created = new Date(comment.created_at);
        if (!Number.isNaN(created.getTime())) {
            const time = element('time', 'discussion__time', dates.format(created));
            time.dateTime = created.toISOString();
            meta.append(time);
        }
        const actions = element('div', 'discussion__actions');
        const replyForm = this.composer(comment.id);
        replyForm.id = `discussion-compose-${comment.id}`;
        replyForm.hidden = !this.openComposers.has(comment.id);
        const reply = button('Ответить', () => {
            replyForm.hidden = !replyForm.hidden;
            if (replyForm.hidden) this.openComposers.delete(comment.id);
            else this.openComposers.add(comment.id);
            reply.setAttribute('aria-expanded', String(!replyForm.hidden));
            if (!replyForm.hidden) replyForm.querySelector('textarea').focus();
        });
        reply.setAttribute('aria-expanded', String(!replyForm.hidden));
        reply.setAttribute('aria-controls', replyForm.id);
        actions.append(reply);
        copy.append(meta, element('p', 'discussion__text', comment.content), actions, replyForm);
        row.append(avatar, copy);
        node.append(row);
        if (!replies.length) return node;

        const thread = element('div', 'discussion__replies');
        thread.id = `discussion-replies-${comment.id}`;
        thread.style.setProperty('--indent-scale', String(0.72 ** Math.max(0, depth - 1)));
        for (const child of replies) thread.append(this.renderBranch(child, depth + 1));
        const count = thread.querySelectorAll('.discussion__row').length;
        const number = count + ' ' + ({ one: 'ответ', few: 'ответа' }[plural.select(count)] || 'ответов');
        const sync = () => {
            thread.hidden = this.collapsed.has(comment.id);
            toggle.textContent = thread.hidden ? `Показать ${number}` : count === 1 ? 'Скрыть ответ' : 'Скрыть ответы';
            toggle.setAttribute('aria-expanded', String(!thread.hidden));
        };
        const toggle = button('', () => {
            if (this.collapsed.has(comment.id)) this.collapsed.delete(comment.id);
            else this.collapsed.add(comment.id);
            sync();
        });
        toggle.setAttribute('aria-controls', thread.id);
        sync();
        actions.append(toggle);
        node.append(thread);
        return node;
    }

    private composer(parentId: string | null): HTMLFormElement {
        const key = parentId || '';
        const form = element('form', 'discussion__compose');
        const field = element('textarea', 'discussion__field');
        field.rows = 2;
        field.required = true;
        field.placeholder = parentId ? 'Написать ответ…' : 'Написать комментарий…';
        field.setAttribute('aria-label', parentId ? 'Текст ответа' : 'Текст комментария');
        field.value = this.drafts.get(key) || '';
        const send = element('button', 'discussion__send', 'Отправить');
        send.type = 'submit';
        const status = element('p', 'discussion__status');
        status.setAttribute('role', 'status');
        form.append(field, send, status);
        field.addEventListener('input', () => {
            this.drafts.set(key, field.value);
            field.setCustomValidity('');
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (this.sending.size || this.loading) {
                if (!this.sending.has(key)) status.textContent = 'Дождитесь окончания текущего запроса.';
                return;
            }
            const text = field.value.trim();
            if (!text) {
                field.setCustomValidity('Введите текст перед отправкой.');
                field.reportValidity();
                return;
            }
            const userId = loginStore.getState().user?.id;
            if (!userId) {
                if (this.loginOpening) return;
                this.loginOpening = true;
                try {
                    const modal = await new LoginFormView().render();
                    if (!this.destroyed) document.body.append(modal);
                } catch {
                    status.textContent = 'Не удалось открыть форму входа. Попробуйте ещё раз.';
                } finally {
                    this.loginOpening = false;
                }
                return;
            }
            this.sending.add(key);
            send.disabled = field.readOnly = true;
            send.textContent = 'Отправляем…';
            status.textContent = '';
            const result = await ajax.post('/comments', { article_id: this.postId, user_id: userId, content: text, reply_to: parentId });
            this.sending.delete(key);
            if (this.destroyed) return;
            send.disabled = field.readOnly = false;
            send.textContent = 'Отправить';
            if (result.status !== 200 && result.status !== 201) {
                status.textContent = result.status === 401 || result.status === 403
                    ? 'Войдите снова и повторите отправку. Текст сохранён.'
                    : 'Сервер не подтвердил отправку. Текст сохранён.';
                return;
            }
            field.value = '';
            if (!parentId) status.textContent = 'Комментарий отправлен.';
            this.drafts.delete(key);
            this.openComposers.delete(key);
            this.collapsed.delete(parentId);
            if (isComment(result.data)) {
                this.comments.set(result.data.id, result.data);
                this.render();
            } else {
                await this.load();
            }
        });
        return form;
    }

    destroy(): void {
        this.destroyed = true;
    }
}
