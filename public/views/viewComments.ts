import { Comment } from '../components/Comment/Comment';
import { commentsStore, Comment as StoredComment } from '../stores/storeComments';
import { dispatcher } from '../dispatcher/dispatcher';
import { loginStore } from '../stores/storeLogin';
import { LoginFormView } from './viewLogin';

export class CommentView {
    private readonly list = document.createElement('div');
    private destroyed = false;
    private listVersion = 0;
    private submitted = false;
    private items: StoredComment[] | null = null;
    private input?: HTMLInputElement;
    private submit?: HTMLButtonElement;
    private status?: HTMLElement;
    private readonly onChange = () => this.update();
    private readonly load = () => dispatcher.dispatch('COMMENTS_LOAD_REQUEST', { postId: this.postId });

    constructor(private container: HTMLElement, private postId: string) {}

    async init(): Promise<void> {
        const heading = document.createElement('h2');
        heading.className = 'comments-heading';
        heading.textContent = 'Комментарии';
        this.list.setAttribute('aria-live', 'polite');
        this.container.append(heading, this.list);
        commentsStore.addListener(this.onChange);
        this.load();

        const user = loginStore.getState().user;
        const composer = await new Comment({
            commentId: 'empty',
            postId: this.postId,
            user: { name: user?.name || 'Вы', subtitle: '', avatar: user?.avatar || '/img/defaultAvatar.jpg', isSubscribed: true },
            postTitle: '', postDate: '', text: ''
        }).render().catch(() => null);
        if (!composer || this.destroyed) return;
        this.container.insertBefore(composer, this.list);
        this.input = composer.querySelector('input');
        this.submit = composer.querySelector('button[type="submit"]');
        this.status = composer.querySelector('[role="status"]');
        composer.querySelector('form')?.addEventListener('submit', event => {
            event.preventDefault();
            const text = this.input.value.trim();
            if (this.submitted) return;
            if (!text) {
                this.status.textContent = 'Напишите комментарий перед отправкой.';
                this.input.focus();
                return;
            }
            if (!loginStore.getState().isLoggedIn) {
                new LoginFormView().render().then(modal => {
                    if (!this.destroyed) document.body.append(modal);
                });
                return;
            }
            this.submitted = true;
            dispatcher.dispatch('COMMENT_CREATE_REQUEST', { postId: this.postId, text });
        });
        this.update();
    }

    private update(): void {
        const state = commentsStore.getState();
        if (this.destroyed || state.postId !== this.postId) return;
        if (this.submitted && this.submit && this.input && this.status) {
            this.submit.disabled = state.isSubmitting;
            this.submit.textContent = state.isSubmitting ? 'Отправляем…' : 'Отправить';
            this.input.readOnly = state.isSubmitting;
            this.status.textContent = state.submitError || '';
            this.status.classList.remove('comment-submit-status--success');
            if (!state.isSubmitting) {
                this.submitted = false;
                if (!state.submitError) {
                    this.input.value = '';
                    this.status.textContent = 'Комментарий опубликован.';
                    this.status.classList.add('comment-submit-status--success');
                    const count = this.container.parentElement?.querySelector('.post-card .tag[data-key="comments"] .tag__count');
                    if (count) count.textContent = String((Number(count.textContent) || 0) + 1);
                }
            }
        }

        if (state.error || (state.isLoading && !this.items)) {
            this.listVersion++;
            const status = document.createElement('div');
            status.className = state.error ? 'comments-load-error' : 'comments-loader';
            status.textContent = state.error || 'Загружаем комментарии…';
            if (state.error) {
                const retry = document.createElement('button');
                retry.type = 'button';
                retry.textContent = 'Повторить';
                retry.onclick = this.load;
                status.append(retry);
            }
            this.list.replaceChildren(status);
            this.items = null;
        } else if (!state.isLoading && this.items !== state.comments) {
            this.items = state.comments;
            void this.renderComments(state.comments);
        }
    }

    private async renderComments(comments: StoredComment[]): Promise<void> {
        const version = ++this.listVersion;
        try {
            const elements = await Promise.all(comments.map(comment => new Comment({
                commentId: comment.id,
                postId: this.postId,
                user: {
                    name: comment.authorName,
                    subtitle: '',
                    avatar: comment.authorAvatar || '/img/defaultAvatar.jpg',
                    isSubscribed: false,
                    id: comment.authorId
                },
                postTitle: '',
                postDate: comment.postDate ? new Date(comment.postDate).toLocaleDateString('ru-RU') : '',
                text: comment.text,
                attachment: comment.attachment
            }).render()));
            if (!this.destroyed && version === this.listVersion) this.list.replaceChildren(...elements);
        } catch {
            if (!this.destroyed && version === this.listVersion) this.list.textContent = 'Не удалось показать комментарии.';
        }
    }

    destroy(): void {
        this.destroyed = true;
        commentsStore.removeListener(this.onChange);
    }
}
