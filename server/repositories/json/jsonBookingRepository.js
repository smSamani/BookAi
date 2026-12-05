import * as defaultStore from "../../services/bookingStore.js";

export function createJsonBookingRepository({ store = defaultStore } = {}) {
  return Object.freeze({
    createBooking: (input) => store.createBooking(input),

    async findBookingById(id) {
      const booking = await store.getBooking(id);
      return booking?.id === id ? booking : undefined;
    },

    async findBookingByReference(reference) {
      const booking = await store.getBooking(reference);
      return booking?.reference === reference ? booking : undefined;
    },

    listBookings: (filters = {}) => store.listBookings(filters),

    async updateBookingStatus(identifier, input) {
      return store.updateBookingStatus(identifier, input);
    },

    async appendStatusHistory({ bookingId, toStatus, note = "", actor = "system" } = {}) {
      const current = await store.getBooking(bookingId);
      if (!current) return undefined;
      return store.updateBookingStatus(bookingId, { status: toStatus || current.status, note, actor });
    },

    async getStatusHistory(identifier) {
      const booking = await store.getBooking(identifier);
      return booking ? booking.statusHistory || [] : undefined;
    },

    assignBooking: (identifier, input) => store.assignBooking(identifier, input),

    addRepairChatMessage: (identifier, input) => store.addBookingMessage(identifier, input),

    async getRepairChatMessages(identifier) {
      const booking = await store.getBooking(identifier);
      return booking ? booking.messages || [] : undefined;
    },
  });
}
