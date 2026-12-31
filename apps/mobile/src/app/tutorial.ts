import { ref } from "vue";
/** The tutorial opened again from the settings: it goes back there */
export const isTutorialOpen = ref(false);
export const showTutorial = () => { isTutorialOpen.value = true; };
