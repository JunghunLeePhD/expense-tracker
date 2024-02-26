export type $Item = {
	id: number;
	country: string;
	date: string;
	kind: string;
	method: stgring;
	owner: string;
	price: number;
	memo: string;
};

export enum EnumAction {
	addItem = 'addItem',
	removeItem = 'removeItem'
}
