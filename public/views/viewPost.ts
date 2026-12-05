import { BaseView } from './viewBase';
import { PostCard, PostCardProps } from '../components/PostCard/PostCard';
import { dispatcher } from '../dispatcher/dispatcher';
import { postStore, Post } from '../stores/storePost';
import { loginStore } from '../stores/storeLogin';
import { userListStore } from '../stores/storeUserList';
import { CommentView } from './viewComments'; // Импортируем CommentView

export class PostView extends BaseView {
    private postId: string;
    private postCard: PostCard | null = null;
    private boundPostStoreHandler: () => void;
    private postWrapper: HTMLElement | null = null;
    private container: HTMLElement;
    private boundUserListStoreHandler: () => void;
    private commentView: CommentView | null = null; // Добавляем для комментариев

    constructor(container: HTMLElement, params: { id: string }) {
        super();
        this.container = container;
        this.postId = params.id;
        this.boundPostStoreHandler = this.handlePostStoreChange.bind(this);
        this.boundUserListStoreHandler = this.handleUserListStoreChange.bind(this);
        
        // Подписываемся ТОЛЬКО на postStore
        postStore.addListener(this.boundPostStoreHandler);
    }

    protected determineCurrentCategory(): void {
        this.currentCategory = '';
    }

    async render(): Promise<HTMLElement> {
        this.isDestroyed = false;
        
        // Рендерим базовую структуру
        await this.renderPageLayout();
        dispatcher.dispatch('POST_LOAD_REQUEST', { postId: this.postId });
        
        // Подписываемся на обновления userListStore
        userListStore.addListener(this.boundUserListStoreHandler);
        
        // Добавляем контент в container
        if (this.container && this.rootElement) {
            this.container.appendChild(this.rootElement);
        }
        
        return this.rootElement!;
    }

    protected async renderMainContent(): Promise<HTMLElement> {
        const pageElement = document.createElement('div');

        this.postWrapper = document.createElement('div');
        this.postWrapper.className = 'post-wrapper';
        this.postWrapper.id = 'post-wrapper';

        // Показываем загрузку
        this.postWrapper.innerHTML = `
            <div class="post-view__loader" style="text-align: center; padding: 40px;">
                Загрузка поста...
            </div>
        `;

        pageElement.appendChild(this.postWrapper);

        // Создаем контейнер для комментариев (из основной ветки)
        const commentsContainer = document.createElement('section');
        commentsContainer.id = 'comments-section';
        commentsContainer.className = 'discussion';
        commentsContainer.hidden = true;
        pageElement.appendChild(commentsContainer);

        return pageElement;
    }

    private handlePostStoreChange(): void {
        if (this.isDestroyed || !this.postWrapper) return;

        const state = postStore.getState();

        if (state.isLoading) {
            this.postWrapper.innerHTML = `
                <div class="post-view__loader" style="text-align: center; padding: 40px;">
                    Загрузка поста...
                </div>
            `;
            return;
        }

        if (state.error) {
            const error = document.createElement('div');
            error.className = 'post-view__error';
            error.setAttribute('role', 'alert');
            error.textContent = state.error;
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = 'Повторить';
            retry.onclick = () => dispatcher.dispatch('POST_LOAD_REQUEST', { postId: this.postId });
            error.append(retry);
            this.postWrapper.replaceChildren(error);
            return;
        }

        if (state.post && String(state.post.id) === this.postId) {
            this.renderPostInWrapper(state.post, this.postWrapper);
        }
    }

    private handleUserListStoreChange(): void {
        if (this.isDestroyed) return;
        // Используем метод из BaseView
        this.updateUserListContent();
    }

    private async renderPostInWrapper(post: Post, wrapper: HTMLElement): Promise<void> {
        const authState = loginStore.getState();
        const currentUserId = authState.user?.id;
        const isOwnPost = !!currentUserId && String(currentUserId) === String(post.authorId);

        const postData: PostCardProps = {
            postId: post.id,
            authorId: post.authorId,
            user: {
                name: post.authorName || 'Аноним',
                subtitle: post.theme || 'Блог',
                avatar: post.authorAvatar || '/img/defaultAvatar.jpg',
                isSubscribed: true,
                id: post.authorId
            },
            title: post.title || '',
            text: post.content || '',
            image: post.image,
            detail: true,
            tags: Array.isArray(post.tags) ? post.tags : [],
            commentsCount: post.commentsCount || 0,
            repostsCount: post.repostsCount || 0,
            viewsCount: post.viewsCount || 0,
            onCommentsClick: () => this.rootElement?.querySelector('#comments-section')?.scrollIntoView(),
            isOwnPost: isOwnPost
        };

        try {
            this.postCard = new PostCard(postData);
            const postElement = await this.postCard.render();
            if (this.isDestroyed) return;
            wrapper.innerHTML = '';
            wrapper.appendChild(postElement);
            const discussion = this.rootElement?.querySelector<HTMLElement>('#comments-section');
            if (discussion && !this.commentView) {
                discussion.hidden = false;
                this.commentView = new CommentView(discussion, this.postId, count => {
                    const tag = wrapper.querySelector('.tag[data-key="comments"]');
                    const label = tag?.querySelector('.tag__count');
                    if (label) label.textContent = String(count);
                    tag?.setAttribute('aria-label', `Открыть обсуждение, всего реплик: ${count}`);
                });
                this.commentView.init();
            }
        } catch (error) {
            console.error('Error rendering post:', error);
            wrapper.innerHTML = `
                <div class="post-view__error" style="text-align: center; padding: 40px; color: var(--text-failure);">
                    Не удалось отобразить пост
                </div>
            `;
        }
    }

    destroy(): void {
        // Отписываемся от userListStore
        userListStore.removeListener(this.boundUserListStoreHandler);
        
        // Отписываемся от postStore
        postStore.removeListener(this.boundPostStoreHandler);
        
        // Уничтожаем CommentView (новое)
        if (this.commentView) {
            this.commentView.destroy?.(); // Используем optional chaining на случай если destroy нет
            this.commentView = null;
        }
        
        super.destroy();
        
        // Очищаем ссылки
        this.postCard = null;
        this.postWrapper = null;
        
        // Удаляем из container
        if (this.container && this.rootElement && this.rootElement.parentNode === this.container) {
            this.container.removeChild(this.rootElement);
        }
    }
}
