// Brukes bare av Android-bygget på Windows (se android/app/build.gradle).
// React Native sender der --entry-file som en sti relativt til apps/mobile,
// mens Metro ellers bruker monorepo-roten og ikke finner index.js.
process.env.EXPO_NO_METRO_WORKSPACE_ROOT = "1";
