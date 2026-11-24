/** 兼容入口：注入时钟的唯一实现已下沉到 common，供 notebook / media 共用。 */
export { NOTEBOOK_CLOCK, systemClock, type NotebookClock } from '../../common/notebook-clock';
